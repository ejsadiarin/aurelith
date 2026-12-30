"""Seraphine out of her model sheets (#155): python3 assets-src/characters/seraphine.py <folder of sheets> <out.vrm> [sheet.png] [--seaside [dye] | --outfit <base|field|town|ritual>]

The sheets are pictures 1536 × 1024 (01 base body, 02 outfit without coat, 03 whole outfit, 04 head,
05 the clothes alone, hands and boots, 06 the whole outfit once more, refined: the last word on colours and trims). All tables count in
pixels of sheet 02: `row` down its front view, `off` from the body's middle (+ her left), `z` across its side view.
The shapes, colours and folds are the sheets'; trims, seams and strands are drawn by formula, so they are sharp from near.
"""
import math
import os
import sys

import numpy as np
from PIL import Image

import hand

from kit import ARM, DOLL, RGB, Base, Model, P, Rig, Weights, at, bare_body, blur, calm, curve, cut_along, ease, extent, forms, finer, cut_folds, elf_ears, grid_uv, grow, inside, into_stance, line, mixed, near, normals, outward, pen, quads, relief, round_ear, rounder, sample, shrink, smooth, spread, swell, tress, to_line, unit, wiggle

SEA = "--seaside" in sys.argv  # dressed for the beach (#149); its colours: ivory, lagoon, coral, midnight
if SEA:
    DYE = (sys.argv[sys.argv.index("--seaside") + 1 :] or ["ivory"])[0]
    sys.argv = sys.argv[: sys.argv.index("--seaside")]
BASE = "--base" in sys.argv  # the creator's base body (#155): barefoot, in plain underwear, as tall as every created hero
if BASE:
    sys.argv.remove("--base")
EARS = "elf"
if "--ears" in sys.argv:  # elf (hers) or round
    EARS = sys.argv.pop(sys.argv.index("--ears") + 1)
    sys.argv.remove("--ears")
HAIR = "long"
if "--hair" in sys.argv:  # long (hers), back, pony, bob, waves, hime
    HAIR = sys.argv.pop(sys.argv.index("--hair") + 1)
    sys.argv.remove("--hair")
WEAR = None  # what the creator's bodies wear (outfits.py): traveller, mage, fighter
if "--wear" in sys.argv:
    WEAR = sys.argv.pop(sys.argv.index("--wear") + 1)
    sys.argv.remove("--wear")
SEA = SEA or BASE  # bare feet and her own skin
HEELS = WEAR in ("own", "heroine")  # her own clothes over the base body (#262): she stands in her boots, not barefoot
CLEAN = "--old" not in sys.argv  # since 2026-12-26: one flat tone on a round face, hair in broad clumps (docs/CHARACTERS.md); --old: as before
sys.argv = [x for x in sys.argv if x != "--old"]
OUTFIT = None  # her other clothes (wardrobe.py)
if "--outfit" in sys.argv:
    OUTFIT = sys.argv[sys.argv.index("--outfit") + 1]
    sys.argv = sys.argv[: sys.argv.index("--outfit")]
DIR, OUT = sys.argv[1], sys.argv[2]
SOLE, TOP, TALL, CX, CZ = 1000.0, 19.0, 1.947 if BASE else 1.86, 260.0, 620.0  # the base is 1.90 m barefoot
S = TALL / (SOLE - TOP)
FOOT = 1.12 * TALL / 1.86  # the bare foot against the base body's
GROUND = 925 + 0.087 * FOOT / S if SEA and not HEELS else SOLE  # the row she stands on: barefoot she is as much smaller as her heels were high
Y = lambda r: (GROUND - np.asarray(r, float)) * S
X = lambda o: -np.asarray(o, float) * S
Z = lambda z: (np.asarray(z, float) - CZ) * S
row, off, zed = (lambda p: GROUND - p[..., 1] / S), (lambda p: -p[..., 0] / S), (lambda p: p[..., 2] / S + CZ)
XYZ = lambda o, r, z: np.stack(np.broadcast_arrays(X(o), Y(r), Z(z)), -1)
SHEET = {k: np.asarray(Image.open(f"{DIR}/{f}").convert("RGB")).astype(np.float32) for k, f in {1: "01-base-body.png", 2: "02-outfit-no-coat.png", 3: "03-outfit-full.png", 4: "04-head.png"}.items()}
# The head's sheet is larger: from rows, offs and z to its pixels.
H4 = 2.235
r4 = lambda r: 12 + (r - TOP) * H4

# Since 2026-12-26 (#205, approved); PLAIN=1 builds her as she was before: her hair with a colour underneath and deeper clumps, its shade on the brow, eyes with clear edges, cut folds.
ALIVE = "PLAIN" not in os.environ
CUT_FOLDS = ALIVE
PLUM, PLUM_LOW, VIOLET, CORSET, LEG, BOOT, WRAP, BELT = RGB(0x98447B, 0x713261, 0x412750, 0x3B2545, 0x382241, 0x362040, 0x4B2856, 0x33223B)
GOLD, GOLD_LIT, GOLD_LOW, INK, LINING, SOLE_ = RGB(0xE8C27C, 0xF8E3AC, 0xC0904A, 0x1C1124, 0xB5AAD0, 0x35223F)
SKIN, SKIN_LOW, IVORY, IVORY_LIT, IVORY_LOW, STRAND, LINE, NECK, OUTLINE = RGB(0xFFF0EA, 0xF5CCC3, 0xF1E9DC, 0xFDFAF4, 0xDCCFBD, 0xA08A70, 0x5C3B32, 0xEFC4BA, 0x4A1F22)
UNDER, UNDER_LOW = RGB(0xCFA6C4, 0xB184AA)
if ALIVE:
    IVORY_LOW = RGB(0xDDC4BC)[0]
if OUTFIT:
    import wardrobe

    globals().update({k: RGB(c)[0] for k, c in wardrobe.LOOK[OUTFIT]["paint"].items()})

# ---------------------------------------------------------------- measured
#        row   half width, front, back: the trunk
TRUNK = [[146, 16.6, 611, 646], [160, 16.8, 610, 648], [168, 17.8, 609, 651], [176, 24, 606.5, 655], [184, 45, 601.5, 660], [190, 60, 597, 663], [198, 70.5, 589, 665], [206, 73.5, 580, 666], [220, 70.5, 564, 664], [235, 66.5, 550, 660], [250, 64, 539, 655], [262, 62, 537, 652], [274, 58, 542, 649], [286, 52.5, 555, 647], [300, 48.5, 563.5, 645], [325, 44.5, 568, 643], [340, 46.8, 568.5, 644.5], [356, 54.5, 567.5, 647], [370, 62.5, 566.5, 650.5], [384, 70, 567.5, 655], [398, 76, 569, 661.5], [412, 80.2, 571, 668], [426, 83.2, 573, 673], [440, 85, 574, 675.5], [454, 85, 573.5, 675.5], [484, 84, 574, 669]]
#        row   middle, half width, front, back: a leg
LEGS = [[440, 45.5, 39.8, 574, 675.5], [454, 45.5, 39.5, 573.5, 675.5], [484, 44, 39, 574, 669], [508, 43, 36.6, 575, 667], [532, 42.5, 34.4, 577.6, 664], [556, 41.5, 32.4, 580.5, 660], [580, 40.3, 29.7, 583.5, 657], [604, 39, 27.3, 588.4, 654], [628, 38, 24.6, 592.4, 651], [652, 38.3, 23.4, 595.4, 650.6], [676, 41, 22.2, 602, 652.6], [700, 44, 24, 606, 660.6], [724, 45, 26.5, 608.4, 667.6], [748, 45.2, 27.2, 609.4, 670], [772, 44.6, 25.1, 611.4, 668.6], [796, 44, 21.6, 614.3, 664.6], [820, 43.3, 18.5, 615.3, 660.6], [844, 42.7, 15.5, 617.2, 656.8], [868, 42, 13.6, 618, 654], [892, 41, 13.4, 617, 652], [910, 40.6, 13.9, 615, 653]]
#        row   middle, half width, front, back: a boot, to the sole
BOOTS = [[872, 41.9, 13.7, 617.6, 653.8], [884, 41.4, 13.9, 616.9, 653], [893, 41, 14.6, 616, 653], [899, 41, 16.2, 613.8, 655], [905, 40.8, 16, 613.6, 655], [911, 40.6, 14.7, 614.6, 653.6], [920, 40.2, 15, 613, 654], [930, 40, 16, 610.4, 656.5], [941, 39.9, 17, 606.4, 659.5], [952, 39.8, 17.9, 598.6, 661], [960, 39.7, 18.5, 592, 660.6], [966, 39.6, 19.2, 585, 648], [972, 39.5, 19.9, 577.5, 634], [978, 39.5, 20.5, 569, 627], [983, 39.5, 21, 561.5, 622], [987, 39.5, 21.4, 557.6, 618], [990.5, 39.5, 21.6, 556, 615], [993.5, 39.5, 21.6, 556, 612.5]]
#        row   half width, front, back: the hair's outline
SHELL = [[18.7, 0.4, 628, 630], [19.1, 6, 621, 637], [20.4, 13, 613, 644], [22.8, 20.6, 604, 653], [25.4, 26.8, 597, 660], [32.4, 35.8, 582, 670], [39.6, 41.8, 573.7, 676.6], [46.7, 46, 568, 681], [53.9, 49, 564, 684.7], [61, 51.2, 562, 687], [68.2, 52.8, 560.7, 689], [75.4, 53.7, 561, 690], [90, 54, 565, 690.5], [110, 54, 566, 690.5], [126, 54, 570, 690.5], [147, 55, 575, 692], [170, 57, 580, 694], [200, 60, 590, 698], [235, 62.5, 600, 703], [270, 62.5, 600, 709], [300, 58.5, 600, 716], [340, 52, 600, 726], [380, 44, 600, 734], [432, 34, 600, 739]]
FOLD = lambda r: np.interp(r, [40, 88, 120, 150, 190, 230, 300, 356, 400, 432], [626, 632, 640, 645, 655, 662, 665, 673, 684, 692])  # where the back hair's sheet ends to the front
#        row   middle (off), middle (z), half width, half depth: the long lock before each ear
LOCK = [[44, 31, 592, 1, 2], [53, 37.5, 592.5, 3, 6], [62, 43.4, 593.6, 5, 10], [72, 47, 597, 6, 12], [82, 48.2, 603, 7, 13], [92, 46.8, 609, 8, 14], [107, 44.4, 611.5, 8.8, 14], [126, 42, 610, 7.8, 13], [145, 40.4, 604, 7, 11.4], [163, 41.4, 596, 7.6, 11.4], [182, 45, 584, 9.4, 12.4], [200.5, 50.3, 574, 11, 11], [219, 55.5, 568, 10.8, 10], [232, 57.6, 565, 9.8, 9], [259, 57.6, 559, 6.6, 6], [275, 54, 555.5, 4, 3.8], [290, 49, 553, 0.4, 0.4]]
LOCK_B = [[150, 45, 607, 1, 3], [170, 48, 600, 4, 6], [190, 53, 588, 6, 7], [210, 60, 578, 6, 7], [230, 64, 571, 5.6, 6.5], [250, 65, 566, 4, 5], [266, 63, 562, 2, 3], [276, 61, 560, 0.3, 0.3]]
#        the loose strand that falls outside the shoulder
WISP = [[86, 47, 645, 1, 3], [104, 49.5, 646, 3.6, 7.5], [124, 52, 646, 5.6, 8.4], [145, 57.5, 645, 7, 8.4], [174, 71.5, 642, 8.6, 8], [203, 92, 638, 7, 7.2], [220, 100, 636, 6.4, 6.6], [240, 104, 634, 5.6, 5.8], [262, 103.5, 632, 4, 4.4], [280, 99.5, 631, 2, 2.2], [298, 93, 630, 0.2, 0.2]]
WISP_B = [[120, 53, 655, 1, 3], [150, 60, 655, 5, 6], [180, 72, 652, 6.5, 6], [210, 86, 648, 6, 6], [240, 94, 645, 5, 5], [262, 95, 643, 3, 3.4], [278, 92.5, 642, 0.3, 0.3]]
#        strands on the back hair: sign, rows, off at the top and the tip, how far behind
TRAIL = [(1, 120, 392, 26, 27, 2.6, 8.5), (-1, 120, 378, 30, 31, 2.6, 8), (1, 150, 340, 44, 45, 2, 7), (-1, 150, 350, 45, 42, 2, 7.5), (1, 100, 418, 9, 9, 3, 9), (-1, 100, 408, 10, 12, 3, 9)]
#        locks under the back hair, for whoever looks from the side: sign, rows, off, z at the top and the tip, half depth
SWEEP = [(1, 180, 372, 40, 672, 690, 13), (-1, 180, 366, 41, 672, 688, 13), (1, 170, 424, 30, 682, 704, 14), (-1, 170, 418, 31, 682, 702, 14), (1, 200, 462, 16, 690, 722, 13), (-1, 200, 452, 17, 690, 718, 13), (1, 230, 402, 37, 690, 728, 8), (-1, 230, 396, 38, 690, 726, 8)]
#        strands that leave the back hair and curl at their ends: off, then row, z, half depth
CURL = [(11, [(195, 690, 0.6), (250, 711, 3.6), (300, 731, 4.4), (350, 744, 4.2), (400, 743, 3.6), (440, 732, 2.4), (468, 718, 0.25)]),
    (-15, [(205, 690, 0.6), (270, 716, 3.4), (330, 744, 3.8), (380, 755, 3.2), (420, 751, 2.4), (452, 739, 0.25)]),
    (22, [(225, 684, 0.6), (300, 710, 6), (360, 725, 7), (415, 729, 6), (455, 721, 3.4), (484, 705, 0.25)]),
    (-24, [(225, 684, 0.6), (300, 706, 6), (360, 717, 7), (408, 718, 5.4), (446, 710, 3), (472, 696, 0.25)]),
    (41, [(180, 680, 0.5), (240, 703, 2.2), (290, 724, 2.4), (330, 737, 2), (358, 737, 1.4), (384, 729, 0.25)]),
    (-43, [(170, 678, 0.5), (230, 699, 2.2), (280, 719, 2.4), (318, 732, 2), (346, 733, 1.4), (370, 726, 0.25)])]
if HAIR == "pony":  # drawn up: close to the skull down to the nape
    SHELL = [q for q in SHELL if q[0] < 72] + [[75.4, 53, 561, 688], [90, 51, 565, 683], [104, 46.5, 569, 675], [116, 40, 575, 666], [126, 33, 582, 658], [136, 26, 590, 652], [146, 22, 596, 649], [434, 20, 600, 649]]
elif HAIR == "bob":  # round the jaw, turned in at its ends
    SHELL = [q for q in SHELL if q[0] < 80] + [[90, 55, 561, 690], [106, 56.5, 561, 688.5], [122, 57, 562, 684], [136, 55.5, 564.5, 677], [148, 52, 568, 669], [158, 47, 573, 661], [168, 42, 579, 653], [434, 30, 590, 650]]
elif HAIR == "hime":  # one smooth curtain to its level end
    SHELL = [q for q in SHELL if q[0] < 200] + [[200, 58.5, 590, 697], [235, 59.5, 600, 701], [300, 59, 600, 706], [380, 57.5, 600, 711], [432, 56.5, 600, 713]]
if BASE:  # clear of whatever she wears over the chest
    LOCK, LOCK_B = ([[r, o, z - 5.5 * float(np.interp(r, [180, 215], [0, 1])), a, b] for r, o, z, a, b in q] for q in (LOCK, LOCK_B))
if HAIR in ("back", "pony", "bob", "hime"):
    LOCK_B, WISP, WISP_B = None, None, None
if HAIR in ("pony", "bob", "hime"):
    TRAIL, SWEEP, CURL = [], [], []
if HAIR == "back":  # nothing falls before the shoulders
    LOCK = None
elif HAIR == "pony":  # one short strand before each ear
    LOCK = [[50, 35, 588, 1, 2], [60, 42, 588, 3.4, 6], [72, 46, 591, 4.4, 8], [86, 46, 596, 4.8, 8.4], [102, 42.6, 598, 4.8, 8], [120, 39, 596, 4.4, 7], [138, 36.6, 592, 3.6, 5.6], [154, 36.4, 588, 2.2, 3.4], [168, 38, 585, 0.3, 0.3]]
elif HAIR == "bob":
    LOCK = LOCK[:7] + [[126, 43, 603, 7.6, 12], [142, 40.5, 596, 6.8, 10.4], [156, 36.5, 589, 4.6, 7], [168, 32, 583, 0.4, 0.4]]
elif HAIR == "hime":  # to the cheek, cut straight across
    LOCK = LOCK[:7] + [[122, 43.8, 610, 9, 14], [137, 43, 607.5, 9.2, 14]]
#        row   front edge (off, z), outermost (off, z), back edge (off, z): the coat's panels
COAT = [[360, 46, 577, 61, 611, 40, 652], [368, 48.5, 577, 66, 613, 42, 656], [380, 51.5, 576, 73.5, 617, 43, 661], [400, 55, 576, 83, 620, 44, 671], [420, 58, 576.5, 90.5, 622, 45, 679], [440, 60.5, 577.5, 97, 624, 45.5, 685], [460, 63, 579, 102, 626, 46, 690], [500, 67.5, 581.5, 107, 629, 46, 696], [556, 72.5, 584, 114, 632, 46, 701], [652, 79, 587, 127.5, 636, 46, 708], [748, 87, 589.5, 141.5, 640, 46, 716], [848, 95, 592, 154.5, 645, 46, 724]]
HEM = wardrobe.LOOK[OUTFIT]["hem"] or 846.0 if OUTFIT else 846.0
SHORT = HEELS and "SHORT" in os.environ  # instead of the coat a short panel at each hip, longest at the side; her legs stay free
if SHORT:
    HEM = 526.0
if HEELS:  # cut for the base body: room behind and at the side where its hips are fuller, falling back into the old line
    _room = lambda r: float(np.interp(r, [366, 400, 430, 465, 500, 560, 660], [0, 9, 17, 18, 15, 8, 0]))
    _at = lambda r: [float(np.interp(r, [q[0] for q in COAT], [q[k] for q in COAT])) for k in range(1, 7)]
    COAT = [[r, a, b, c + 0.25 * _room(r), d, e, g + _room(r)] for r, (a, b, c, d, e, g) in ((r, _at(r)) for r in sorted({q[0] for q in COAT} | {400, 430, 465, 500, 560, 660}))]
if HEM > 848:  # to the floor: the panels go on as they fall
    COAT.append([HEM + 2, 100, 594, 163, 649, 46, 731])
#        the hole over the hip, in the side view: z, row
HIP = [(585, 366), (603, 366), (608, 378), (618, 386), (640, 391), (658, 396), (672, 410), (678, 428), (675, 448), (656, 476), (632, 463), (608, 441), (596, 420), (588, 392)]
GIRDLE = [[334, 51, 566, 650], [338, 52, 565, 651], [352, 58, 564, 653], [366, 64.5, 562, 657], [369, 65.5, 562, 658]]

# ---------------------------------------------------------------- the body and its bones

base = Base(".cache/assets-src/vrm/x/base_female/Base_Female.vrm")
HEAD = 0.934 * TALL / 1.72
CHIN = 151.0
posed = {
    "Bip_C_Hips": P(0, Y(396), Z(620)), "Bip_C_Spine": P(0, Y(366), Z(614)), "Bip_C_Chest": P(0, Y(318), Z(612)), "Bip_C_UpperChest": P(0, Y(262), Z(620)),
    "Bip_C_Neck": P(0, Y(178), Z(632)), "Bip_C_Head": P(0, Y(CHIN) + (base.was("Bip_C_Head")[1] - 1.354) * HEAD, Z(629)),
}
ELBOW, WRIST = (107, 335, 645), (152, 434, 624)
for s, x in (("L", 1), ("R", -1)):
    m = lambda o, r, z: XYZ(x * o, r, z)
    posed |= {f"Bip_{s}_{n}": m(*q) for n, q in dict(Shoulder=(14, 196, 632), UpperArm=(65, 203, 637), LowerArm=ELBOW, Hand=WRIST, UpperLeg=(42, 408, 621), LowerLeg=(39.5, 655, 623), Foot=(40.5, 925, 635), ToeBase=(39.5, 978, 585)).items()}
if SEA and not HEELS:
    for s in "LR":
        posed[f"Bip_{s}_ToeBase"] = posed[f"Bip_{s}_Foot"] + (base.was(f"Bip_{s}_ToeBase") - base.was(f"Bip_{s}_Foot")) * FOOT
rig = Rig(base, posed, 0.94 * TALL / 1.72, curl=0.1, head=HEAD)
model = Model(rig)
put, chart = model.put, model.chart
BONES = rig.BONES
SHADE = dict(cloth=(0.66, 0.58, 0.74), skin=(0.95, 0.79, 0.78), hair=(0.94, 0.905, 0.885))


if BASE:  # the bust as round as on her sheet: full from above, a clear fold beneath
    TRUNK = [q for q in TRUNK if not 200 < q[0] < 300] + [[206, 73.5, 577, 666], [220, 70.5, 559.5, 664], [235, 66.5, 545.5, 660], [250, 64, 538.5, 655], [262, 62, 537.5, 652], [272, 59, 541, 649.5], [281, 55, 549, 648], [289, 51.8, 558.5, 646.6]]
    TRUNK.sort(key=lambda q: q[0])
if BASE:  # full thighs that taper to a slim knee, a calf that sits high, a slender ankle
    LEGS = [[r, m, w + float(np.interp(r, [484, 532, 580, 620, 652, 676, 712, 736, 772, 810, 844, 880, 905], [0, 1.8, 1.6, 0.2, -0.9, -1.2, -0.6, -0.8, -2.2, -2.4, -1.4, -0.8, 0])), a, b] for r, m, w, a, b in LEGS]


def body():
    v, uv, w0, f = bare_body(rig, (0, 1, 2) if SEA else (0, 2))
    v, f, (uv, w0) = finer(v, f, [uv, w0])
    # Arms as thick as they are drawn, before they bend: rings about each bone.
    along = np.full(len(v), -1.0)
    for s, sg in (("L", -1), ("R", 1)):
        sh, el, wr = (base.was(f"Bip_{s}_{n}") for n in ("UpperArm", "LowerArm", "Hand"))
        t = np.where(v[:, 0] * sg < el[0] * sg, (v[:, 0] - sh[0]) / (el[0] - sh[0]), 1 + (v[:, 0] - el[0]) / (wr[0] - el[0]))
        mine = (v[:, 0] * sg > 0) & (w0[:, [i for i, n in enumerate(BONES) if n.startswith(f"Bip_{s}") and any(q in n for q in ARM)]].sum(1) > 0.02)
        along[mine] = t[mine]
        rows = np.linspace(0.25, 1.98, 36)
        c, r = [], []
        for q in rows:
            m = mine & (np.abs(t - q) < 0.05)
            c.append(((v[m, 1:].min(0) + v[m, 1:].max(0)) / 2)); r.append(np.ptp(v[m, 1:], axis=0) / 2)
        c, r = np.array(c), np.array(r)
        want = curve([[0.0, 16.5, 17.5], [0.3, 14.4, 16.6], [0.6, 13.2, 15.4], [0.9, 12.6, 14.4], [1.0, 12.6, 14.4], [1.2, 13, 14.6], [1.45, 11.9, 13.2], [1.75, 9.6, 10.7], [1.9, 8.8, 9.9], [2.0, 8.7, 9.9]], t) * S
        k = (smooth(t, 0.22, 0.5) * (1 - smooth(t, 1.9, 2.02)) * mine)[:, None]
        cc = np.stack([np.interp(t, rows, c[:, i]) for i in (0, 1)], 1)
        rr = np.stack([np.interp(t, rows, r[:, i]) for i in (0, 1)], 1)
        v[:, 1:] += ((cc + (v[:, 1:] - cc) * want / rr) - v[:, 1:]) * k
    v = into_stance(rig, v, w0, FOOT if SEA else None)
    arm = w0[:, [i for i, n in enumerate(BONES) if any(q in n for q in ARM)]].sum(1)
    r, trunk = row(v), arm < 0.35

    x, z = v[:, 0] / S, zed(v)
    ex, ez = extent(trunk, np.abs(x), r, 150, 482), extent(trunk, z, r, 150, 482)
    t, e_x, e_z = curve(TRUNK, r), at(ex, r), at(ez, r)
    tx = x * t[:, 0] / np.maximum(e_x[:, 1], 0.4)
    tz = t[:, 1] + (z - e_z[:, 0]) / np.maximum(e_z[:, 1] - e_z[:, 0], 0.4) * (t[:, 2] - t[:, 1])
    # The waist and the neck are smooth rounds: nothing of the base body's folds shows at the edge.
    mid, deep = (t[:, 1] + t[:, 2]) / 2, (t[:, 2] - t[:, 1]) / 2
    a_ = np.arctan2(tx / np.maximum(t[:, 0], 0.4), -(tz - mid) / np.maximum(deep, 0.4))
    e_ = 2 / 2.3
    rx, rz = t[:, 0] * np.sign(np.sin(a_)) * np.abs(np.sin(a_)) ** e_, mid - deep * np.sign(np.cos(a_)) * np.abs(np.cos(a_)) ** e_
    round_ = (smooth(r, 288, 306) * (1 - smooth(r, 392, 425)) + (1 - smooth(r, 168, 178))) * trunk
    tx, tz = tx + (rx - tx) * round_, tz + (rz - tz) * round_
    lx, lz = tx.copy(), tz.copy()
    for s in (-1, 1):
        m = trunk & (np.sign(x) == s) & (r > 440)
        mm = m & (r > 452)
        a, b = extent(mm, x * s, r, 454, 915), extent(mm, z, r, 454, 915)
        l, a, b = curve(LEGS, r[m]), at(a, r[m]), at(b, r[m])
        lx[m] = s * (l[:, 0] + ((x[m] * s - a[:, 0]) / (a[:, 1] - a[:, 0]) * 2 - 1) * l[:, 1])
        lz[m] = l[:, 2] + (z[m] - b[:, 0]) / (b[:, 1] - b[:, 0]) * (l[:, 3] - l[:, 2])
    l = curve(LEGS, np.maximum(r, 440))
    m_, d_ = (l[:, 2] + l[:, 3]) / 2, (l[:, 3] - l[:, 2]) / 2
    sg_ = np.sign(x)
    b_ = np.arctan2((lx * sg_ - l[:, 0]) / l[:, 1], -(lz - m_) / d_)
    ro_ = smooth(r, 486, 540) * (trunk & (r > 440))
    qx, qz = sg_ * (l[:, 0] + l[:, 1] * np.sign(np.sin(b_)) * np.abs(np.sin(b_)) ** 0.94), m_ - d_ * np.sign(np.cos(b_)) * np.abs(np.cos(b_)) ** 0.94
    lx, lz = lx + (qx - lx) * ro_, lz + (qz - lz) * ro_
    leg = smooth(r, 462, 482)
    k = (1 - smooth(arm, 0.02, 0.5)) * smooth(r, 143, 152) * (1 - smooth(r, 880, 912) if SEA else 1)
    v[:, 0] += ((tx + (lx - tx) * leg) - x) * S * k
    v[:, 2] += ((tz + (lz - tz) * leg) - z) * S * k
    # The base body's collarbones and tendons go: neck and shoulders are one clean line.
    _k, i = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_inverse=True)
    i = i.ravel()
    m = np.zeros((i.max() + 1, 3))
    m[i] = v
    e = np.unique(np.sort(i[np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])], 1), axis=0)
    r = row(m)
    soft = (smooth(r, 154, 164) * (1 - smooth(r, 196, 214)) * (1 - smooth(np.abs(off(m)), 40, 58)))[:, None]
    deg = np.bincount(e.ravel(), minlength=len(m))[:, None]
    for _ in range(26):
        q = np.zeros_like(m)
        np.add.at(q, e[:, 0], m[e[:, 1]])
        np.add.at(q, e[:, 1], m[e[:, 0]])
        m = m + (q / np.maximum(deg, 1) - m) * soft * 0.6
    if BASE:  # nothing covers her ribs: one clean plane from under the bust to the waist
        r = row(m)
        soft = (smooth(r, 288, 298) * (1 - smooth(r, 350, 380)) * (np.abs(off(m)) < 66))[:, None]
        for step in range(36):
            q = np.zeros_like(m)
            np.add.at(q, e[:, 0], m[e[:, 1]])
            np.add.at(q, e[:, 1], m[e[:, 0]])
            m = m + (q / np.maximum(deg, 1) - m) * soft * (0.6 if step % 2 == 0 else -0.6)
    if SEA:  # The foot is a smooth shape; its front ends in a wall that the toes cover.
        soft = smooth(row(m), 896, 916)[:, None]
        for step in range(24):
            q = np.zeros_like(m)
            np.add.at(q, e[:, 0], m[e[:, 1]])
            np.add.at(q, e[:, 1], m[e[:, 0]])
            m = m + (q / np.maximum(deg, 1) - m) * soft * (0.5 if step % 2 == 0 else -0.52)
        # Slimmer above the ankle, a soft bone on each side, and a heel that does not stand out.
        ro_, sg_ = row(m), np.sign(m[:, 0])
        slim = 1 - 0.09 * np.exp(-(((ro_ - 908) / 16) ** 2))
        mx = X(40.5) * -sg_
        m[:, 0] = np.where(ro_ > 860, mx + (m[:, 0] - mx) * slim, m[:, 0])
        z, wall = zed(m), 562 + 0.42 * np.maximum(np.abs(off(m)) - 28, 0)
        m[:, 2] += np.where((z < wall) & (row(m) > 930), (wall - z) * 0.85, 0) * S
    v = m[i]
    if not SEA:
        f = f[row(v[f]).min(1) < 896]
    if BASE:  # what her clothes used to hide: a figure with clear, soft forms
        n, r = calm(v, f, 22), row(v)
        a = np.abs(off(v))
        v0, k_ = v, smooth(arm, 0.2, 0.6)[:, None]
        v = swell(v0, n, a, r, [
            (30, 251, 20, 22, 4.6, -1), (0, 250, 10, 27, -10.0, -1),  # the bust, two forms with a valley between
            (0, 322, 3.5, 36, -1.1, -1), (11, 318, 8, 34, 0.8, -1), (27, 330, 5, 34, -0.9, -1),  # belly
            (0, 300, 6, 70, -2.0, 1), (17, 300, 10, 60, 1.2, 1), (34, 226, 15, 18, 1.4, 1),  # the back's furrow, shoulder blades
            (47, 548, 14, 46, 1.6, -1), (30, 622, 8, 20, 1.6, -1), (40, 570, 16, 44, 1.2, 1), (38, 662, 8, 9, 1.4, -1),  # thigh, knee
            (44, 732, 14, 30, 1.4, 1)], S)
        # The seat is one long curve with the back and the thigh: out of the small of the back, fullest low, round into the fold.
        full = curve([[352, 0], [372, 0.8], [390, 3.6], [408, 8.0], [424, 11.6], [440, 13.6], [454, 13.7], [467, 12.0], [479, 9.0], [490, 6.2], [502, 4.4], [518, 3.6], [545, 3.0], [580, 1.6], [620, 0]], np.clip(r, 352, 620))[:, 0]
        wide = curve([[0, 0.42], [7, 0.66], [16, 0.92], [30, 1.0], [44, 0.92], [56, 0.68], [68, 0.34], [80, 0.06], [90, 0]], np.clip(a, 0, 90))[:, 0]
        on_ = (1 - k_[:, 0]) * smooth(n[:, 2], -0.25, 0.45)
        v = v + P(0, 0, S) * (full * wide * on_)[:, None]
        v[:, 0] += np.sign(v[:, 0]) * S * 2.6 * np.exp(-(((r - 446) / 34) ** 2)) * smooth(a, 40, 74) * (1 - k_[:, 0])  # and the hip goes with it
        lean = a - np.interp(r, [203, 335, 434], [65, 107, 152])
        v = v * (1 - k_) + k_ * swell(v0, n, lean, r, [(4, 226, 14, 18, 1.0, 0)], S)
    if BASE and not WEAR:
        v = hand.shaped("seraphine", v, f, uv)
    n = calm(v, f, 22)
    if BASE:  # the light falls on each form of its own there; arms and legs stay smooth
        k = smooth(row(v), 214, 230) * (1 - smooth(row(v), 284, 296)) * (arm < 0.2)
        k = np.maximum(k, 0.8 * smooth(row(v), 404, 418) * (1 - smooth(row(v), 482, 496)) * (arm < 0.2) * smooth(n[:, 2], 0.05, 0.4))
        n = unit(n + (calm(v, f, 11) - n) * k[:, None])
    if SEA:
        return v, w0, arm, dict(f=f, n=n, uv=uv, along=along)
    c = along[f].mean(1)
    flesh = (c > 1.89) | (row(v[f]).mean(1) < 153) & (c < 0)
    full = Weights(rig, len(v))
    full.w[:, : w0.shape[1]] = w0
    ww = full.done()
    for name, on, mat in (("suit", ~flesh, "cloth"), ("skin", flesh, "skin")):
        put(name, v, f[on], uv, "body", ww, mat, n=n, extra=dict(arm=along))
    return v, w0, arm, dict(f=f, n=n, uv=uv, along=along)


# ---------------------------------------------------------------- the paint


def lit(q, amount=0.1):
    """A little of a painter's light from above and before."""
    return 1 + amount * (0.55 * q.n[:, 1] - 0.45 * q.n[:, 2] - 0.25)


def gold(c, d, half, shine=0.0, ink=0.55):
    """A band of gold `half` wide about d = 0, with a lit upper side and ink along both edges."""
    c = mixed(c, INK, line(d, half + ink))
    g = mixed(mixed(GOLD, GOLD_LIT, smooth(-d / half, 0.1, 0.75) * 0.75), GOLD_LOW, smooth(d / half, 0.35, 0.95) * 0.7)
    g = g * (1 + 0.1 * np.asarray(shine))[..., None]
    return mixed(c, np.clip(g, 0, 255), line(d, half))


def folds():
    """How light the cloth of sheet 02 is against its own colour: front and back, with trims, hair and ink taken out."""
    im = SHEET[2]
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    lum = im @ np.array([0.3, 0.59, 0.11], np.float32)
    ground = (b >= r + 4) & (lum > 150)
    trim = grow((r - b > 45) & (r > 150) | (lum > 150), 2)
    plum = ~trim & ~ground & (r - g > 38) & (lum > 50)
    dark = ~trim & ~ground & ~grow(plum, 1) & (lum < 75) & (lum > 30)
    out = {}
    for k, m, mid in (("plum", plum, 92.0), ("dark", dark, 46.0)):
        m = shrink(m, 1)
        q = np.clip(np.where(m, lum / mid, 1), 0.62, 1.22)
        out[k] = blur(spread(q[..., None], m)[..., 0], 0.8)
    return out


FOLDS = folds()


def fold(q, kind, amount=1.0):
    r, o = row(q.p), off(q.p)
    f, b = sample(FOLDS[kind], CX + o, r), sample(FOLDS[kind], 975 - o, r)
    b = np.where((r < 430) & (np.abs(o) < 66), 0.97, b)  # the hair hides her back in the drawing
    f = np.where((np.abs(o) > 34) & (r < 296), 1 + (f - 1) * (1 - smooth(np.abs(o), 34, 46) * (1 - smooth(np.abs(o), 66, 74))), f)
    k = smooth(q.n[:, 2], -0.35, 0.35)
    return 1 + ((f + (b - f) * k) - 1) * amount


def suit(q):
    r, o, z, nz = row(q.p), off(q.p), zed(q.p), q.n[:, 2]
    a = np.abs(o)
    t = q.arm
    front = np.where(r < 205, 1 - smooth(z, 624, 625), 1 - smooth(nz, 0.0, 0.25))
    light = lit(q)
    # The trunk: plum above, corset and leggings below.
    fp = 1 + (fold(q, "plum") - 1) * np.where(t < 0, 1 - 0.85 * smooth(r, 205, 225), 0.35)
    c = mixed(PLUM_LOW, PLUM, smooth(fp, 0.76, 0.96)) * (0.9 + 0.1 * fp)[:, None]
    bs = np.interp(a, [0, 9, 25, 43, 53, 61], [273.4, 273.4, 270.5, 262, 266, 288])
    c = mixed(c, PLUM_LOW, 0.8 * front * smooth(r - bs, -0.5, 0.5) * (t < 0))  # under the bust, one clean shade
    c = mixed(c, PLUM * 1.16, 0.45 * front * pen([(54, 226), (57, 240), (54, 252)], a, r, 1.5, 0.6) * (t < 0))
    for l in ([(51, 229), (43, 221), (31, 219)], [(47, 236), (39, 230), (30, 232)]):  # folds over it
        c = mixed(c, PLUM_LOW * 0.86, 0.7 * front * pen(l, a, r, 0.8) * (t < 0.05))
    c = mixed(c, INK, 0.6 * front * pen([(51, 256), (43, 270), (36, 287)], a, r, 0.32, 0.2) * (t < 0))
    # Between the shoulder blades.
    behind = 1 - front
    for l in ([(38, 208), (22, 213), (4, 221)], [(30, 199), (16, 203), (3, 206)]):
        c = mixed(c, PLUM_LOW, 0.55 * behind * pen(l, a, r, 2.2, 0.8) * (t < 0))
    c = mixed(c, PLUM_LOW * 0.8, 0.8 * behind * line(r - 176 - 0.02 * a * a, 0.35) * (a < 26))
    c = mixed(c, PLUM_LOW, 0.55 * smooth(r, 180, 160) * smooth(q.n[:, 2], -0.2, 0.5) * (t < 0.1) * (r < 185))
    # Shadows: beside the body, in the armpit, under the hair.
    c = mixed(c, PLUM_LOW, 0.7 * smooth(np.hypot((z - 640) / 20, (r - 232) / 26), 1.02, 0.98) * smooth(np.abs(q.n[:, 0]), 0.5, 0.7) * (t < 0.02))  # in the armpit
    c = mixed(c, PLUM_LOW, 0.8 * smooth(-q.n[:, 1], 0.28, 0.36) * (t > 0) * (t < 1.0))
    # The dark front: the collar, then the V.
    edge = curve([[150, 15.4], [170, 15.4], [177, 17], [183, 21.5], [188, 27.5], [192, 31], [198, 31.6], [206, 30], [218, 25.6], [230, 20], [242, 14.2], [252, 10], [262, 8], [274, 7]], r)[:, 0]
    v_ = (edge - a) * front - (1 - front) * 9
    v_ = np.where(r < 189, np.maximum(v_, np.interp(r, [150, 170, 178, 184, 188], [624.5, 624, 618, 606, 590]) - z), v_)
    c = mixed(c, VIOLET * (0.86 + 0.14 * fold(q, "dark", 0.6))[:, None], smooth(v_, -0.3, 0.3) * (r < 273.5) * (t < 0.2))
    seam = line(r - 190.5 - 2.2 * np.exp(-((a / 7) ** 2)) - 0.03 * a, 0.42) * (a < 31) * front
    c = mixed(c, INK, seam * 0.8)
    c = mixed(c, VIOLET * 1.32, line(r - 192.6 - 2.0 * np.exp(-((a / 8) ** 2)), 0.6, 0.5) * (a > 2) * (a < 18) * front * 0.55)
    slope = np.where((r > 200) & (r < 250), 0.82, np.where(r < 200, 0.98, 0.99))
    vg = (a - edge - 1.2) * slope
    on = front * (r > 187.6) * (r < 273.2) * (t < 0.2)
    c = c + (gold(c, vg, 1.25, 0.3) - c) * on[:, None]
    c = mixed(c, INK, line(o, 0.45) * front * (r > 156) * (r < 273) * (t < 0.2))
    c = mixed(c, INK, line(r - 273.4, 0.4) * (a < 9) * front * (t < 0.2) * 0.8)
    # The arch over each shoulder: before it ends at the arm, behind it runs on into a chevron.
    side = smooth(z, 628, 650)
    arch = (a - (70.5 - (r - 190) * 0.4) * (1 - side) - np.interp(r, [170, 182, 228], [61, 59, 45]) * side) * 0.93
    k = np.where(z > 640, r < 227.5, r < 217) * (r > 170) * (t < 0.45)
    w = 2.3 * np.where(z > 640, 1, 1 - 0.8 * smooth(r, 200, 217))
    c = c + (gold(c, arch, w, 0.4) - c) * k[:, None]
    chevron = (r - 247 + a * 0.42) * 0.92
    c = c + (gold(c, chevron, 2.1, 0.3) - c) * ((a < 46.5) * (z > 632) * (t < 0.05))[:, None]
    # The corset.
    top = 284.5 + 8.5 * np.clip(1 - a / 44, 0, 1)
    top = top + (np.interp(a, [0, 40, 53, 60], [269, 250, 262, 272]) - top) * smooth(z, 612, 634)
    low = (r > top) & (t < 0)
    cor = CORSET * (0.84 + 0.18 * fold(q, "dark", 0.8))[:, None]
    cor = mixed(cor, INK, line(a - np.interp(r, [288, 325, 340], [30, 26, 28]), 0.4) * front * 0.75)
    cor = mixed(cor, INK, line(a - 38 + 0.1 * (r - 320), 0.4) * smooth(nz, 0, 0.3) * 0.6)
    cor = mixed(cor, PLUM_LOW, line(a, 2.1, 0.3) * smooth(nz, 0, 0.3) * 0.9)
    cor = mixed(cor, CORSET * 1.3, smooth(np.abs(q.n[:, 0]), 0.62, 0.7) * (1 - smooth(np.abs(q.n[:, 0]), 0.86, 0.94)) * 0.6)
    lace = line(a, 5.9, 0.3) * front * (r > 294.5) * (r < 345)
    chev = (r - 294 - a * 0.85) % 9.6
    cor = mixed(cor, INK, lace)
    cor = mixed(cor, mixed(GOLD, GOLD_LIT, smooth(chev, 3.4, 1.4) * 0.5), lace * smooth(chev, 0.0, 0.45) * (1 - smooth(chev, 3.6, 4.1)) * smooth(a, 0.0, 0.3))
    c = np.where(low[:, None], cor, c)
    # Leggings, their seams; the boots' long shafts.
    legs = LEG * (0.82 + 0.2 * fold(q, "dark", 1.0))[:, None]
    legs = mixed(legs, INK, line(o, 0.4) * (r < 452) * 0.75)
    legs = mixed(legs, BOOT * 1.12, smooth(r, 536, 537) * (1 - smooth(r, 549, 550)))
    legs = mixed(legs, BOOT * (0.82 + 0.2 * fold(q, "dark", 1.0))[:, None], smooth(r, 659, 660))
    legs = legs * (1 - 0.35 * (1 - smooth(r - 3 * np.cos(o * 0.09), 377, 378)))[:, None]  # the belt's
    for y, w_ in ((437, 1.0), (444, 0.8)):  # creases where the legs begin
        legs = mixed(legs, INK, line(r - y + 0.42 * (36 - a), 0.45 * w_) * smooth(a, 12, 20) * (1 - smooth(a, 40, 52)) * front * 0.8)
    c = np.where(((r > 350) & (t < 0))[:, None], legs, c)
    c = c * light[:, None]
    c = np.where((t < 0)[:, None], gold(c, (r - top) * (1 - 0.1 * smooth(z, 612, 634)), 1.7, wiggle(o * 0.08, 1)), c)
    for y, h in ((531.8, 3.1), (659.3, 2.4)):
        mid = np.where(o > 0, 42, -42)
        c = np.where((r > 500)[:, None], gold(c, r - y - 0.9 * nz, h, wiggle(o * 0.1, 2)), c)
    # Sleeves: folds at the bend, a band, the wraps, a band.
    sleeve = (t > 0.08) & (t < 1.2)
    c = np.where(sleeve[:, None], mixed(c, PLUM_LOW, 0.85 * smooth(q.n[:, 0] * np.sign(o) + 0.07 * np.sin(r * 0.11), 0.3, 0.38)), c)
    for l, w_ in (([(79, 299), (97, 310), (114, 317)], 1.15), ([(96, 325), (108, 321), (118, 325)], 0.9), ([(92, 330), (104, 334), (113, 330)], 2.1), ([(98, 343), (108, 340), (119, 343)], 0.7), ([(84, 262), (79, 271), (77, 284)], 1.0)):
        c = np.where(sleeve[:, None], mixed(c, PLUM_LOW, 0.9 * pen(l, a, r, w_, 0.3) * smooth(np.abs(q.n[:, 2]), 0.25, 0.45)), c)
    for l, w_ in (([(658, 300), (646, 297), (631, 307)], 1.3), ([(648, 311), (636, 312), (629, 318)], 1.1), ([(660, 322), (650, 328), (637, 327)], 1.5)):
        c = np.where(sleeve[:, None], mixed(c, PLUM_LOW, 0.9 * pen(l, z, r, w_, 0.3) * smooth(-q.n[:, 0] * np.sign(o), 0.6, 0.8)), c)
    # A band lies aslant round the upper arm.
    aslant = ((a - 62) * 51 - (r - 238) * 34) / 61.3 + 2.2 * np.sin(np.clip((r - 238) / 51, 0, 1) * np.pi)
    c = np.where(((t > 0.1) & (t < 0.9))[:, None], gold(c, aslant, 1.7, wiggle(r * 0.09, 5)), c)
    wr = (t - 1.2) * 109
    wraps = WRAP * (1 + 0.05 * np.sin(wr * 0.8))[:, None] * light[:, None]
    wd = (wr + 0.16 * (z - 634) + 0.8 * np.sin((z - 634) * 0.12 + np.floor(wr / 9) * 2)) % 9.2
    wraps = mixed(wraps, INK, line(wd - 4.6, 0.42) * 0.85)
    wraps = mixed(wraps, WRAP * 1.35, line(wd - 5.9, 0.7, 0.5) * 0.35)
    c = np.where((t > 1.2)[:, None], wraps, c)
    c = np.where((t > 1.0)[:, None], gold(c, wr, 2.3, wiggle(z * 0.1, 3)), c)
    c = np.where((t > 1.6)[:, None], gold(c, (t - 1.865) * 109, 2.3, wiggle(z * 0.12, 4)), c)
    # Skin: neck and hands.
    bare = (t > 1.89) | (r < 153) & (t < 0)
    flesh = mixed(SKIN, SKIN_LOW, np.where(t > 1.8, 0.45 * smooth(q.n[:, 1], 0.1, -0.5), 1.0))
    flesh = np.where((t > 1.8)[:, None], flesh, mixed(NECK, SKIN_LOW, smooth(r, 146, 154) * 0.5))
    return np.where(bare[:, None], flesh, c)


def strands(seed, n=26, dark=0.9, wide=1.0, long=0):
    """Hair on a lock: runs of light and shade down its length, a few fine lines."""
    if CLEAN:  # few strokes, broad and tapered: a clump, not a comb
        n, wide, dark, long = max(5, round(n * 0.34)), wide * 1.9, dark * 0.6, min(long, 2)
    rnd = np.random.default_rng(seed)
    runs = [(rnd.random(), rnd.uniform(0.012, 0.045) * wide, rnd.uniform(-0.05, 0.05) * wide, rnd.uniform(-0.2, 0.8), rnd.uniform(0.35, 0.9), rnd.random() * 6, rnd.uniform(0.45, 0.95)) for _ in range(n)]

    def paint(q):
        u, v = q.uv[:, 0], q.uv[:, 1]
        c = np.repeat(IVORY[None], len(u), 0)
        for i, (u0, w, drift, a, l, ph, k) in enumerate(runs):
            uu = u - u0 - drift * v - 0.012 * wide * np.sin(v * 5 + ph)
            uu = uu - np.round(uu)
            # Each run is a pointed stroke.
            t = np.clip((v - a) / (l + 0.15), 0, 1)
            pen = np.clip(4 * t * (1 - t), 0, 1) ** 0.6
            if i % 3 == 0:
                c = mixed(c, IVORY_LIT, (1 - smooth(np.abs(uu), w * pen * 0.8, w * pen * 0.95 + 0.0006)) * k * (pen > 0.02))
            elif i % 3 == 1:
                c = mixed(c, IVORY_LOW, (1 - smooth(np.abs(uu), w * pen * 0.7, w * pen * 0.85 + 0.0006)) * k * (pen > 0.02))
            else:
                h = (0.0014 + (0.0026 if CLEAN else 0.0045) * wide) * pen
                c = mixed(c, STRAND, (1 - smooth(np.abs(uu), h * 0.5, h + 0.0004)) * k * dark * (pen > 0.02))
        if long:
            # What an animator draws last: one side of the lock in shade, and a few lines that run its whole length and split at the tip.
            x = np.sin(u * math.tau)
            c = mixed(c, IVORY_LOW, 0.75 * smooth(x + 0.10 * np.sin(v * 9 + seed), 0.5, 0.56) * smooth(v, 0.03, 0.2))
            for i in range(long):
                at_, a, b = -0.75 + 1.5 * (i + 0.5) / long + rnd.uniform(-0.12, 0.12), rnd.uniform(-0.1, 0.35), rnd.uniform(0.7, 1.1)
                t = np.clip((v - a) / (b - a), 0, 1)
                c = mixed(c, STRAND, (1 - smooth(np.abs(x - at_ * (1 - 0.25 * v) - 0.05 * np.sin(v * 6 + i)), 0.012, 0.045)) * np.clip(4 * t * (1 - t), 0, 1) ** 0.5 * 0.7)
        return c

    return paint


# ---------------------------------------------------------------- hair


f1 = lambda *q: [((160 + x / 7 - 280.8) / H4, TOP + (40 + y / 7 - 12) / H4) for x, y in q]  # traced on sheet 04 at seven times its size
FRINGE = [
    f1((262, 250), (575, 250), (545, 500), (497, 680), (440, 800), (383, 928), (366, 880), (352, 800), (335, 880), (300, 955), (262, 965)),
    f1((515, 250), (690, 250), (662, 560), (643, 740), (632, 880), (604, 928), (566, 880), (548, 760), (532, 640), (530, 480)),
    f1((650, 250), (770, 250), (745, 700), (772, 945), (742, 930), (700, 770), (664, 600), (655, 450)),
    f1((690, 250), (965, 250), (962, 640), (950, 760), (912, 945), (806, 945), (757, 820), (722, 700)),
    f1((915, 250), (1062, 250), (1050, 480), (1042, 690), (1012, 800), (976, 925), (958, 860), (955, 740)),
    f1((1050, 250), (1200, 250), (1196, 440), (1252, 620), (1294, 735), (1316, 885), (1268, 868), (1238, 852), (1163, 720), (1108, 600), (1070, 440)),
    f1((1170, 250), (1500, 250), (1490, 700), (1452, 930), (1392, 850), (1332, 690), (1256, 450), (1196, 430)),
]
c2 = lambda *q: [(-(x / 3 + 800 - 975), 130 + y / 3) for x, y in q]  # sheet 02's back at three times
TIPS = [
    c2((300, -300), (765, -300), (735, 330), (700, 470), (654, 600), (604, 740), (562, 840), (531, 899), (503, 830), (466, 740), (415, 620), (368, 480), (330, 330)),
    c2((300, 100), (420, 100), (404, 480), (390, 606), (362, 530), (340, 420), (320, 300)),
    c2((765, 100), (645, 100), (664, 480), (688, 604), (708, 520), (728, 420), (745, 300)),
    c2((415, 450), (505, 450), (505, 740), (490, 858), (458, 760), (426, 640)),
    c2((560, 450), (650, 450), (622, 690), (586, 815), (570, 730)),
]
if CLEAN:  # the broad piece in its middle ends in points too
    FRINGE[3] = f1((690, 250), (965, 250), (962, 640), (946, 790), (902, 968), (868, 868), (836, 972), (782, 850), (722, 700))
if HAIR == "waves":  # parted: two curtains that leave the forehead free
    FRINGE = [[(sg * x, y) for x, y in q] for sg in (1, -1) for q in ([(-3, 30), (-1, 55.5), (6, 63), (16, 74), (28, 87), (40, 98), (62, 104), (62, 30)],)]
if HAIR in ("back", "pony", "bob"):  # no long lock covers the fringe's ends there
    FRINGE += [[(sg * 27, 40), (sg * 50, 40), (sg * 48, 90), (sg * 41, 93), (sg * 37, 97), (sg * 33, 84)] for sg in (1, -1)]
REACH = 25.6  # how far below row 70 the fringe's longest point comes down
if HAIR == "hime":  # one straight cut above the eyes, one across the back
    # Straight, but of strands: gaps of their own height and breadth between them, and no two end quite level.
    gaps = [(-33, 7, 0.8), (-24.5, 15, 1.5), (-15, 8, 0.8), (-6.5, 18, 1.7), (3.5, 9, 0.9), (11.5, 14, 1.4), (21, 19, 1.8), (30, 8, 0.9)]
    ends_ = [90.4, 91.6, 92.4, 91.4, 92.4, 91.8, 92.6, 91.2, 90.6]
    cut_ = lambda x, k: ends_[k] - 2.2 * (x / 48) ** 2
    line_ = [(-62, 86), (-44, 88.2)]
    for k, (x, up, w) in enumerate(gaps):
        line_ += [(x - w, cut_(x - w, k)), (x - 0.45 * w, cut_(x, k) - up * 0.55), (x + 0.2, cut_(x, k) - up), (x + 0.5 * w, cut_(x, k) - up * 0.5), (x + w, cut_(x + w, k + 1))]
    FRINGE = [[(62, 30), (-62, 30), *line_, (44, 88.4), (62, 86)]]
    TIPS = [[(-90, 60), (90, 60), (90, 420), (40, 423), (0, 424), (-40, 423), (-90, 420)]]
    REACH = max(y for _x, y in FRINGE[0]) - 70
within = lambda polys, x, y: np.max([inside(p, x, y) for p in polys], 0)


def bob_end(ang, r):
    """How far a point of the bob lies above its ends: broad points, a little longer in front."""
    x = ang / 17.0
    saw = np.abs(2 * (x - np.floor(x)) - 1)
    return np.interp(ang, [36, 60, 90, 130, 180], [168, 166, 161, 156, 153]) - 7.5 * saw**1.3 - r


def waved(v):
    """Loose waves: every strand swings out and in on its way down, neighbours together, and the whole stands wider."""
    o, r, z = off(v), row(v), zed(v)
    a = np.arctan2(o, 640 - z)
    k = smooth(r, 96, 170)
    ph = (r - 100) / 15.5 + 1.1 * np.sin(a * 2.0) + 0.5 * np.sin(a * 5 + 1)
    before = smooth(620 - z, 0, 20)
    out = k * (5.6 * np.sin(ph) + 7 * smooth(r, 130, 260))
    dz = k * (4.2 * np.cos(ph) * (1 - before) - 2.4 * (1 + np.cos(ph)) * before + 4 * smooth(r, 150, 280) * (1 - before))
    return XYZ(o + np.sign(o) * out * smooth(np.abs(o), 0, 14) + 2.5 * k * np.sin(ph) * (1 - smooth(np.abs(o), 0, 14)), r, z + dz)


def crown(q):
    """Hair drawn as the sheet draws it: strands from the parting out over the head, the fringe's fanning from one point."""
    r, o = row(q.p), off(q.p)
    a = (q.uv[:, 0] - 0.5) * math.tau / 0.98
    v = np.clip((r - 22.5) / 70, 0.004, 1.2)
    fan = o / v**0.3  # which of the fringe's strands this is: its place at the ends, px
    TIED = HAIR == "pony"
    if TIED:  # combed to where it is tied: turns round that pole, and how far from it
        x_, y_, z_ = o, -(r - 78) * 1.15, zed(q.p) - 626
        d_ = np.sqrt(x_**2 + y_**2 + z_**2) + 1e-6
        py, pz = math.sin(math.radians(22)), math.cos(math.radians(22))
        up, along_ = (y_ * pz - z_ * py) / d_, (y_ * py + z_ * pz) / d_
        phi, psi = np.arctan2(x_ / d_, up), np.arccos(np.clip(along_, -1, 1))
    k = np.maximum(np.abs(a) - 0.0, 0)
    mk = lambda u, w: type("Q", (), dict(uv=np.stack([u, w], 1)))
    side = a + np.sign(a) * 0.5 * smooth(r, 75, 22) * np.sin(np.clip(np.abs(a), 0, math.pi))
    c1 = strands(21, 24, dark=0.6, wide=0.8)(mk(fan / 120 + 0.5, v * 0.9))
    c2_ = strands(22, 66, dark=0.6, wide=0.65)(mk(side / math.tau + 0.5, np.clip((r - 19) / 410, 0, 1) ** 0.6))
    r_true = r
    if TIED:
        side, r = phi, 20 + psi * 95
        c2_ = strands(22, 80, dark=0.6, wide=0.5)(mk(side / math.tau + 0.5, np.clip(psi / 2.6, 0, 1)))
    edge = np.abs(fan) - 35.5
    front = (1 - smooth(edge, -0.4, 0.4)) * (np.abs(a) < 1.3) * (r_true < 97)
    c = mixed(c2_, c1, front)
    # Long lines over the sides and down the back, each its own length, and the soft shade that lies along some.
    rnd = np.random.default_rng(5)
    many = 15 if CLEAN else 34
    for i in range(many):
        at_, top, end = -3.05 + 6.1 * (i + rnd.uniform(0.2, 0.8)) / many, rnd.choice([21, 24, 60, 110, 170]), rnd.choice([120, 210, 300, 380, 440])
        if end < top + 60:
            end = top + 120
        t = np.clip((r - top) / (end - top), 0, 1)
        w = np.clip(4 * t * (1 - t), 0, 1) ** 0.5
        d = (side - at_ - 0.022 * np.sin(r * 0.03 + i)) * 52
        c = mixed(c, IVORY_LOW, (1 - smooth(np.abs(d - 1.2 * w), 1.1 * w, 1.1 * w + 0.3)) * (w > 0.02) * (1 - front) * (0.8 if i % 2 else 0.35))
        if CLEAN:  # the side of the clump that turns away lies in one flat shade
            c = mixed(c, IVORY_LOW, (1 - smooth(np.abs(d - 3.4 * w), 3.2 * w, 3.2 * w + 0.35)) * (w > 0.02) * (1 - front) * 0.6)
        c = mixed(c, STRAND, (1 - smooth(np.abs(d), 0.16 * w, 0.16 * w + 0.22)) * (w > 0.02) * (1 - front) * 0.75)
    r = r_true
    # Shade where strands leave the parting and where they end.
    c = mixed(c, IVORY_LOW, 0.55 * smooth(r, 34, 24) * front)
    c = mixed(c, IVORY_LOW, 0.35 * smooth(r, 72, 92) * front)
    # The band of gloss, broken into tongues.
    jag = 3.2 * np.sin(fan * 0.55) + 2.2 * np.sin(fan * 1.31 + 1) + 1.4 * np.sin(fan * 2.9)
    jag2 = 3.0 * np.sin(a * 23) + 2.4 * np.sin(a * 47 + 1) + 1.5 * np.sin(a * 101)
    j = np.where(front > 0.5, jag, jag2)
    if CLEAN:
        # A few broad patches of light at one height, each of some tongues of its own length, with clear hair between them.
        u = np.where(front > 0.5, fan / 15.0 + 0.3, a * 2.5)
        cell, x = np.floor(u), u - np.floor(u)
        rough = lambda k: np.abs(np.sin(k * 12.9898 + 4.1) * 43758.5453) % 1
        h = rough(cell)
        wave = np.sin(x * math.pi) ** 0.5  # a patch is highest in its middle
        y = x * (4 + np.floor(h * 3)) + h
        t, z_ = np.floor(y), y - np.floor(y)
        k = rough(t + cell * 7.3)
        tooth = 0.35 + 0.65 * (1 - np.abs(2 * z_ - 1) ** 1.6)
        up = 47.5 - (3 + 4 * k) * tooth * wave - 1.5 * h
        low = 47.5 + (3.5 + 10 * rough(t * 3.1 + cell)) * tooth * wave - 1.5 * h
        on = smooth(np.minimum(r - up, low - r), -0.35, 0.35) * smooth(np.minimum(x, 1 - x), 0.06 + 0.1 * h, 0.12 + 0.1 * h)
        c = mixed(c, IVORY_LOW, 0.16)
        c = mixed(c, np.array([255.0, 253, 248]), on * 0.9)
    else:
        c = mixed(c, IVORY_LIT, 0.5 * smooth(r - 44 - j * 0.7, -0.6, 0.6) * (1 - smooth(r - 53 - j * 1.2, -0.6, 0.6)))
    # The fringe's border and the long lines the sheet has.
    ln = line(edge, 0.24, 0.2) * (np.abs(a) < 1.3) * (r > 22) * (r < 97)
    for at_ in (-26.5, -12.2, -5.4, 6.4, 12.6, 20.6):
        ln = np.maximum(ln, line(fan - at_ - 0.5 * np.sin(r * 0.09 + at_), 0.2, 0.18) * front * smooth(np.abs(r - 58), 4, 12))
    ln = np.maximum(ln, line(o + 0.25 * np.sin(r), 0.3, 0.2) * (r < 26) * (np.abs(a) < 1.57))  # the parting
    c = mixed(c, mixed(LINE, STRAND, 0.55), ln * 0.8)
    r_ = np.where(r > 70, 70 + (r - 70) * (max(y for p in FRINGE for _x, y in p) - 70) / REACH, r) if CLEAN else r
    if CLEAN:  # the side lock lies on the rest: its shade falls behind it
        z = zed(q.p)
        rear = np.interp(r, [44, 53, 62, 72, 82, 92, 98], [593, 598.5, 603.6, 609, 616, 623, 626])
        c = mixed(c, IVORY_LOW * 0.95, 0.9 * smooth(z, rear - 8, rear - 7) * (1 - smooth(z - rear, 1 + 4 * smooth(r, 50, 80), 1.5 + 4 * smooth(r, 50, 80))) * smooth(r, 46, 60) * (np.abs(a) > 0.9) * (HAIR in ("long", "waves", "hime")))
    d = np.where((np.abs(a) < 0.8) & (r > 48) & (r < 97), within(FRINGE, o, r_), 9)
    if HAIR in ("long", "back", "hime"):
        d = np.where((r > 250) & (np.abs(a) > 1.6), within(TIPS, o, r), d)
    elif HAIR == "bob":
        d = np.where(r > 100, bob_end(np.degrees(np.abs(a)), r), d)
    c = mixed(c, mixed(LINE, np.array([166.0, 120, 104]), 0.4), (1 - smooth(d, 0.12, 0.4)) * 0.9)
    return c * (1 - 0.10 * smooth(r, 200, 430))[:, None]


def hair(bv, bw, arm, cheek):
    put = globals()["put"]
    if HAIR == "waves":
        plain = put

        def put(name, v, f, *rest, n=None, **more):
            v = waved(v)
            plain(name, v, f, *rest, n=None if n is None else normals(v, f), **more)

    rows = np.concatenate([[18.7, 18.85, 19.1, 19.6, 20.4, 21.5, 22.8, 24.2], np.arange(26, 60, 2.4), np.arange(60, 98, 0.9), np.arange(99, 434, 5.0)])
    a = np.radians(np.concatenate([np.linspace(-180, -62, 41)[:-1], np.linspace(-62, 62, 166)[:-1], np.linspace(62, 180, 41)]))
    A, R = np.meshgrid(a, rows)
    t = curve(SHELL, rows)
    mid = np.where(rows < 96, (t[:, 1] + t[:, 2]) / 2, 0) + np.where(rows < 96, 0, FOLD(rows))
    blend = smooth(rows, 60, 100) * (HAIR != "bob")
    mid = (t[:, 1] + t[:, 2]) / 2 * (1 - blend) + FOLD(rows) * blend
    front = np.cos(A) > 0
    fr = mid[:, None] - (mid - t[:, 1])[:, None] * np.cos(A)
    if HAIR != "bob":
        fr = np.where((rows > 98)[:, None], mid[:, None] - 26 * np.cos(A), fr)
    zz = np.where(front, fr, mid[:, None] - (t[:, 2] - mid)[:, None] * np.cos(A))
    # Straight curtains behind are no half pipe: flatter, with soft waves.
    x = t[:, 0, None] * np.sign(np.sin(A)) * np.abs(np.sin(A)) ** 0.92
    zz = zz + 1.6 * np.sin(A * 9 + 1) * smooth(R, 150, 260) * (np.cos(A) < 0.1)
    v = XYZ(x, R, zz).reshape(-1, 3)
    nu = len(a)
    f = quads(nu, len(rows))
    f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1) - 0.02, Z(np.interp(row(v[f].mean(1)), rows, mid))], 1))
    ang, r = np.degrees(np.abs(A)).ravel(), R.ravel()
    uv = np.stack([A.ravel() / math.tau * 0.98 + 0.5, np.interp(r, [18.7, 98, 434], [0, 0.42, 1])], 1)
    # What of it is hair: the fringe by its drawing, the sides to the ear, the length behind, its tips.
    o = off(v)
    # Its tips end where the brows allow: drawn up to there, not cut off there.
    ends = max(y for p in FRINGE for _x, y in p)
    print("the fringe ends at row", ends)
    r_ = 70 + (r - 70) * (ends - 70) / (95.6 - 70 if REACH == 25.6 else REACH) if CLEAN else r
    fringe = np.where(r > 48, within(FRINGE, o, np.where(r > 70, r_, r)), 4)
    fringe = np.where(r < 46, 4, np.minimum(fringe, np.interp(np.abs(o), [35, 39, 46, 50, 60], [95.5, 93, 89, 80, 70]) - r))
    sides = np.minimum(np.interp(ang, [44, 52, 62, 74, 82, 90, 110], [91, 90, 88, 87, 92, 93, 97]) - r, 5)
    if EARS != "elf":  # a round ear stands behind the lock: the hair falls over its top and closes behind it
        sides = np.minimum(np.interp(ang, [44, 52, 62, 74, 82, 90, 110], [91, 90, 91, 97, 100.5, 102, 104]) - r, 5)
    ahead = np.where(ang < 45, fringe, sides)
    behind = np.minimum((ang - np.interp(r, [80, 90, 112, 150, 432], [96, 97, 104, 100, 96] if EARS == "elf" else [80, 80, 84, 92, 96])) * 0.5, np.where(r < 235, 5, within(TIPS, o, r)))
    if HAIR == "back":  # combed back over the ear: its edge climbs from behind the ear to the temple
        ahead = np.where(ang < 45, fringe, np.minimum(np.interp(ang, [44, 52, 62, 74, 86, 97, 110], [84, 85, 87.5, 91, 96, 103, 112]) - r, 5))
    elif HAIR == "pony":  # up from the nape
        ahead = np.where(ang < 45, fringe, np.minimum(np.interp(ang, [44, 56, 70, 84, 98, 112, 130, 155, 180], [87, 90, 95, 102, 111, 121, 129, 135, 137]) - r, 5))
        behind = np.full(len(r), -4.0)
    elif HAIR == "bob":
        behind = np.minimum((ang - np.interp(r, [84, 92, 104, 130, 150, 168], [42, 46, 47, 45, 41, 36])) * 0.8, bob_end(ang, r))
    g = np.maximum(ahead, behind)
    n = normals(v, f)
    v, w_, f = cut_along(v, np.concatenate([uv, n, np.clip(g, -4, 4)[:, None]], 1), f, g)
    uv, n, rim = w_[:, :2], unit(w_[:, 2:5]), w_[:, 5]
    # Five chains across the back, from the nape down.
    cols = np.radians([98, 138, 180, 222, 262])
    down = (165, 215, 265, 315, 365, 415)

    def spot(q, ro):
        h, m = curve(SHELL, np.array([float(ro)]))[0], float(FOLD(ro))
        return XYZ(h[0] * math.sin(q) * (0.8 if ro > 350 else 1), ro, m - (h[2] - m) * math.cos(q) if math.cos(q) < 0 else m - 26 * math.cos(q))

    names = [rig.chain(f"LongHair_{i}_", [spot(q, ro) for ro in down], "Bip_C_Head") for i, q in enumerate(cols)] if HAIR not in ("bob", "pony") else []

    def held(v):
        w, r = Weights(rig, len(v)), row(v)
        h, m = curve(SHELL, r), FOLD(r)
        q = np.arctan2(off(v) / np.maximum(h[:, 0], 1), -(zed(v) - m) / np.maximum(h[:, 2] - m, 1)) % math.tau
        g = np.interp(q, cols, np.arange(5))
        d = np.interp(r, [150, 190, 240, 290, 340, 390], np.arange(6))
        for c in range(5):
            rig.column(names[c], "Bip_C_Head", d, w, np.clip(1 - np.abs(g - c), 0, 1))
        return w.done()

    if HAIR in ("bob", "pony"):  # it moves with the head
        held = lambda v: Weights(rig, len(v)).add("Bip_C_Head", 1.0).done()
    chart("crown", 2200, 1250, crown)
    put("crown", v, f, uv, "crown", held(v), "hair", n=n)
    chart("inside", 64, 256, lambda q: mixed(IVORY_LOW, mixed(UNDER, UNDER_LOW, smooth(np.sin(q.uv[:, 0] * 90), 0.2, 0.5)), smooth(row(q.p), 98, 104)) if ALIVE else mixed(IVORY_LOW, IVORY_LOW * 0.86, 0.5 + 0.5 * np.sin(q.uv[:, 0] * 90)))
    inn = v - n * (0.0004 + 0.0031 * smooth(rim, 0, 2.5))[:, None]
    put("inside", inn, f[:, ::-1], uv, "inside", held(inn), "under" if ALIVE else "liner", n=-n)  # hair, not cloth: no dye reaches it

    fv = cheek[np.abs(off(cheek)) > 8]

    def clear_of_face(o, z, r):
        """The head's half width at a height and depth, a little more: what lies there lies on it."""
        out = np.zeros(o.shape)
        for i in np.ndindex(o.shape):
            if 58 < r[i] < 150:
                m = (np.abs(row(fv) - r[i]) < 5) & (np.abs(zed(fv) - z[i]) < 5)
                if m.any():
                    out[i] = np.abs(off(fv[m])).max() + 1.0
        # Above the ear it lies on the rest of the hair.
        h = curve(SHELL, r)
        m, d = (h[..., 1] + h[..., 2]) / 2, (h[..., 2] - h[..., 1]) / 2
        on = h[..., 0] * np.sqrt(np.clip(1 - ((z - m) / d) ** 2, 0, 1)) - 1.6
        k = smooth(r, 54, 64) * (1 - smooth(r, 94, 108))
        return np.maximum(out, o + np.maximum(on - o, 0) * k)

    def lock(name, tab, chart_, hold, nu=12, top=0.0, clear=False, flat=1.0):
        t0 = np.array(tab, float)
        ro = np.linspace(t0[0, 0], t0[-1, 0], 34)
        level = t0[-1, 3] > 1.5  # cut straight across: its last ring stands twice, for a hard edge, and closes
        if level:
            ro = np.concatenate([ro, ro[-1:], ro[-1:]])
        t = curve(tab, ro)
        t[:, 2:] = np.maximum(t[:, 2:], 0.25)
        if level:
            t[-1, 2:] = 0.05
        for sg in (1, -1):
            q = t.copy()
            if clear:  # it lies on the breast, never in it
                for i, y in enumerate(ro):
                    on = (np.abs(off(bv) - sg * q[i, 0]) < q[i, 2] + 1) & (np.abs(row(bv) - y) < 5) & (arm < 0.6)
                    if y > 176 and on.any():
                        q[i, 1] = min(q[i, 1], zed(bv[on]).min() - q[i, 3] - 1.2)
                q[:, 1] = np.convolve(np.pad(q[:, 1], 4, "edge"), np.ones(9) / 9, "valid")
            b = np.linspace(0, math.tau, nu + 1)
            # A ribbon: it lies along the head, wide from before the cheek to the ear, bowed outward, a few px thick.
            w = np.hypot(q[:, 2], q[:, 3])
            tx, tz, th = q[:, 2] / w, q[:, 3] / w, np.minimum(w * 0.5, 4.2)
            sn, cs = np.sin(b), np.cos(b)
            k = th[:, None] * cs - 0.16 * w[:, None] * sn**2
            o_, z_ = q[:, 0, None] + (tx * w)[:, None] * sn - tz[:, None] * 0.16 * w[:, None] * sn**2, q[:, 1, None] + (tz * w)[:, None] * sn
            push = np.maximum(clear_of_face(o_, z_, np.broadcast_to(ro[:, None], o_.shape)) - o_, 0) if name == "lock" else 0
            if name == "lock":
                push = blur(push, 1.5)
            v = XYZ(sg * (q[:, 0, None] + (tx * w)[:, None] * sn + tz[:, None] * k + push), ro[:, None], q[:, 1, None] + (tz * w)[:, None] * sn - tx[:, None] * k).reshape(-1, 3)
            f = quads(nu + 1, len(ro))
            f = outward(v, f, np.repeat(XYZ(sg * q[:, 0], ro, q[:, 1]), nu + 1, 0)[f].mean(1))
            put(f"{name}{sg}", v, f, grid_uv(nu + 1, len(ro)), chart_, hold(sg, v, q, ro), "hair", keep=True)

    def own(prefix, parent_rows, sg, q, ro, v):
        nm = rig.chain(f"FrontHair_{prefix}{'L' if sg > 0 else 'R'}_", [XYZ(sg * np.interp(y, ro, q[:, 0]), y, np.interp(y, ro, q[:, 1])) for y in parent_rows], "Bip_C_Head")
        made[prefix, sg] = nm
        return rig.column(nm, "Bip_C_Head", np.interp(row(v), [parent_rows[0] - 15, *[y + 12 for y in parent_rows[:-1]]], np.arange(len(parent_rows)))).done()

    made = {}
    rl, rw = (150, 180, 212, 244, 282), (140, 172, 206, 240, 280)
    chart("lock", 440, 1050, strands(11, 18, dark=0.6, long=5)); chart("lockb", 260, 560, strands(12, 10, dark=0.6, long=3)); chart("wisp", 360, 900, strands(13, 16, dark=0.6, long=4)); chart("trail", 360, 1100, (lambda under: (lambda q: under(q) * UNDER / IVORY) if ALIVE else under)(strands(14, 16, dark=0.6, long=3)))
    follow = lambda pre, rr: lambda sg, v, q, ro: rig.column(made[pre, sg], "Bip_C_Head", np.interp(row(v), [rr[0] - 15, *[y + 12 for y in rr[:-1]]], np.arange(5))).done()
    still = lambda sg, v, q, ro: Weights(rig, len(v)).add("Bip_C_Head", 1.0).done()
    if LOCK:
        lock("lock", LOCK, "lock", (lambda sg, v, q, ro: own("Lock", rl, sg, q, ro, v)) if HAIR in ("long", "waves") else still, 14, clear=True)
    if LOCK_B:
        lock("lockb", LOCK_B, "lockb", follow("Lock", rl), 8, clear=True)
    if WISP:
        lock("wisp", WISP, "wisp", lambda sg, v, q, ro: own("Wisp", rw, sg, q, ro, v), 12)
        lock("wispb", WISP_B, "lockb", follow("Wisp", rw), 8)
    if HAIR == "back":  # a strand from each temple, laid over the ear and in among the rest
        for sg in (1, -1):
            for i, line_ in enumerate(([(30, 58, 574, 1, 0.6), (42, 68, 582, 5, 1.6), (51, 79, 598, 7, 2.2), (55.5, 88, 622, 8, 2.4), (55.5, 100, 645, 8.4, 2.4), (54.5, 124, 660, 8.6, 2.4), (55, 170, 668, 8, 2.4), (57, 230, 676, 6.4, 2.2), (55, 290, 684, 3.6, 1.6), (52, 330, 690, 0.3, 0.3)],
                                       [(39, 76, 574, 0.8, 0.4), (45.5, 83, 586, 3, 1.0), (51, 90, 604, 3.8, 1.4), (53.6, 98, 626, 4, 1.4), (54, 112, 645, 4, 1.4), (53.5, 140, 654, 3.4, 1.2), (54, 176, 659, 0.3, 0.3)])):
                on = curve(SHELL, np.array([q[1] for q in line_]))
                m, d = (on[:, 1] + on[:, 2]) / 2, (on[:, 2] - on[:, 1]) / 2
                on = np.where(np.array([q[1] for q in line_]) < 104, on[:, 0] * np.clip(1 - np.abs((np.array([q[2] for q in line_]) - m) / d) ** 2.17, 0, 1) ** 0.46 + 0.5, 0)
                v, f, uv_, _t = tress(XYZ, [(sg * (min(o_, k) if k else o_), *q) for (o_, *q), k in zip(line_, on)], (0, 90, 628))
                put(f"tuck{i}{sg}", v, f, uv_, "wisp" if i == 0 else "lockb", held(v), "hair", keep=True)
    if HAIR == "pony":
        # The tail: one full mass, and strands of their own length round it; a gold ring where it is tied.
        tail = [(0, 54, 684, 7, 7), (0, 45, 698, 11, 9), (0, 46, 714, 15, 12), (0, 64, 731, 19, 14), (0, 100, 741, 22.5, 15), (0, 150, 744, 24, 15), (0, 210, 740, 23.5, 14), (0, 270, 733, 20.5, 12.5), (0, 325, 726, 15, 10), (0, 370, 719, 8, 6), (0, 405, 711, 0.4, 0.4)]
        joints = rig.chain("LongHair_T_", [XYZ(*q) for q in ((0, 64, 731), (0, 120, 742), (0, 180, 742), (0, 240, 736), (0, 300, 729), (0, 360, 721))], "Bip_C_Head")

        def swings(v):
            """The arch stands with the head; from its bend down the tail swings."""
            r = np.where((zed(v) < 716) & (row(v) < 90), 40, row(v))  # only above: the tail's tip curls in as far
            return rig.column(joints, "Bip_C_Head", np.interp(r, [58, 100, 155, 215, 275, 335], np.arange(6)), Weights(rig, len(v)), np.ones(len(v))).done()

        chart("tail", 700, 1300, strands(31, 40, dark=0.7, wide=0.8, long=5))
        v, f, uv_, _t = tress(XYZ, tail, (0, 200, 640), 24, 64)
        put("tail", v, f, uv_, "tail", swings(v), "hair")
        for i, (o_, z_, end, wide) in enumerate([(13, 4, 372, 9), (-14, 3, 388, 9.5), (20, -3, 330, 7), (-21, -2, 346, 7), (6, 9, 418, 9), (-7, 8, 428, 8.5), (0, -9, 440, 10)]):
            u = np.linspace(0, 1, 9)
            base_ = curve([[q[1] if k > 1 else 46 + k * 0.01, *q] for k, q in enumerate(tail)][2:], np.interp(u, [0, 1], [50, 398]))
            r_ = np.interp(u, [0, 1], [50, end])
            pts = [(o_ * math.sin(min(t * 2.6, 1.57)) * (1 - 0.35 * t**3) + 1.6 * math.sin(t * 7 + i), float(rr), float(b_[2]) + z_ * min(t * 3, 1) + 3 * math.sin(t * 5 + i), max(wide * math.sin(min(t * 3 + 0.12, 1.57)) * (1 - t**2.4), 0.3), max(4.4 * (1 - t**2), 0.3)) for t, rr, b_ in zip(u, r_, base_)]
            v, f, uv_, _t = tress(XYZ, pts, (0, float(np.mean(r_)), 700), 10, 40)
            put(f"strand{i}", v, f, uv_, "trail" if i in (6,) else "wisp", swings(v), "hair")
        a_, b_ = np.meshgrid(np.linspace(0, math.tau, 25), np.linspace(0, math.tau, 9))
        way = unit(P(0, 9 * S, 14 * S))
        s2 = np.cross(way, P(1, 0, 0))
        c = np.cos(a_)[..., None] * P(1, 0, 0) + np.sin(a_)[..., None] * s2
        v = (XYZ(0, 50.5, 690) + (c * (9.4 + 1.7 * np.cos(b_))[..., None] + way * (3.6 * np.sin(b_))[..., None]) * S).reshape(-1, 3)
        ff = quads(25, 9)
        chart("tie", 128, 48, lambda q: mixed(mixed(GOLD, GOLD_LIT, smooth(np.sin(q.uv[:, 0] * 25), 0.4, 0.7) * 0.8), GOLD_LOW, smooth(np.abs(q.uv[:, 1] - 0.5), 0.2, 0.4) * 0.6))
        put("tie", v, outward(v, ff, (XYZ(0, 50.5, 690) + c * 9.4 * S).reshape(-1, 3)[ff].mean(1)), grid_uv(25, 9), "tie", Weights(rig, len(v)).add("Bip_C_Head", 1.0).done(), "gold")
    for i, (sg, r0, r1, o0, o1, back, wide) in enumerate(TRAIL):
        ro = np.linspace(r0, r1, 46)
        u = (ro - r0) / (r1 - r0)
        h = curve(SHELL, ro)
        o = o0 + (o1 - o0) * u
        zc = FOLD(ro) + (h[:, 2] - FOLD(ro)) * np.sqrt(np.clip(1 - (o / h[:, 0]) ** 2, 0.02, 1)) + back * smooth(u, 0.05, 0.4) - 2
        wx = np.maximum(wide * smooth(u, 0, 0.35) * np.clip(1 - u, 0, 1) ** 0.6 * 1.15, 0.25)
        b = np.linspace(0, math.tau, 13)
        v = XYZ(sg * (o[:, None] + wx[:, None] * np.sin(b)), ro[:, None], zc[:, None] - np.minimum(wx, 4.5)[:, None] * np.cos(b)).reshape(-1, 3)
        f = quads(13, 46)
        f = outward(v, f, np.repeat(XYZ(sg * o, ro, zc), 13, 0)[f].mean(1))
        put(f"trail{i}", v, f, grid_uv(13, 46), "trail", held(v), "hair")

    for i, (sg, r0, r1, o0, z0, z1, deep) in enumerate(SWEEP):
        ro = np.linspace(r0, r1, 40)
        u = (ro - r0) / (r1 - r0)
        zc = z0 + (z1 - z0) * u**1.4 + 5 * np.sin(u * 5 + i)
        wz = np.maximum(deep * smooth(u, 0, 0.3) * np.clip(1 - u, 0, 1) ** 0.55, 0.25)
        b = np.linspace(0, math.tau, 13)
        ox = o0 * (1 - 0.25 * u)
        v = XYZ(sg * (ox[:, None] + np.minimum(wz * 0.35, 3.4)[:, None] * np.sin(b)), ro[:, None], zc[:, None] - wz[:, None] * np.cos(b)).reshape(-1, 3)
        f = outward(v, quads(13, 40), np.repeat(XYZ(sg * ox, ro, zc), 13, 0)[quads(13, 40)].mean(1))
        put(f"sweep{i}", v, f, grid_uv(13, 40), "trail", held(v), "hair")

    for i, (o0, line_) in enumerate(CURL):
        ro = np.linspace(line_[0][0], line_[-1][0], 54)
        zc, wz = curve(line_, ro).T
        wz = np.maximum(wz, 0.25)
        u, b = (ro - ro[0]) / np.ptp(ro), np.linspace(0, math.tau, 13)
        ox = o0 * (1 - 0.2 * u) + 2.5 * np.sin(u * 5 + i)
        # Across its own way, so it keeps its breadth where it bends.
        g = np.gradient(zc, ro)
        along = np.sqrt(1 + g**2)
        v = XYZ(ox[:, None] + np.minimum(wz * 0.5, 2.8)[:, None] * np.sin(b), ro[:, None] + (wz * g / along)[:, None] * np.cos(b), zc[:, None] - (wz / along)[:, None] * np.cos(b)).reshape(-1, 3)
        f = quads(13, 54)
        f = outward(v, f, np.repeat(XYZ(ox, ro, zc), 13, 0)[f].mean(1))
        put(f"curl{i}", v, f, grid_uv(13, 54), "trail", held(v), "hair")

    if HAIR != "long":
        return
    # The pin, on the fringe at her left: Seraphine's own.
    pts = np.array([(330.5, 94.5), (359, 96.5), (366, 104.5), (352, 120.5), (353.3, 137), (350.4, 137), (344.5, 121), (357, 107.5), (331.5, 103.5)])
    o, r = (pts[:, 0] - 280.8) / H4, TOP + (pts[:, 1] - 12) / H4

    def on_shell(o, r, lift):
        h = curve(SHELL, r)
        m, k = (h[:, 1] + h[:, 2]) / 2, np.sqrt(np.clip(1 - (o / h[:, 0]) ** 2, 0.03, 1))
        p = XYZ(o, r, m - (m - h[:, 1]) * k)
        n = unit(np.stack([p[:, 0], (p[:, 1] - Y(75)) * 0.6, p[:, 2] - Z(m)], 1))
        return p + n * lift

    c = np.array([o.mean(), r.mean()])
    ring = lambda k, lift: on_shell(c[0] + (o - c[0]) * k, c[1] + (r - c[1]) * k, lift)
    n_ = len(o)
    v = np.concatenate([ring(1, -0.002), ring(1, 0.0065), ring(0.97, 0.0085)])
    f = quads(n_, 3, True)
    # The face of it: two bars and the point, by hand.
    tri = np.array([[0, 1, 8], [1, 7, 8], [1, 2, 7], [2, 3, 7], [3, 6, 7], [3, 4, 6], [4, 5, 6]]) + 2 * n_
    f = np.concatenate([outward(v, f, v[: 3 * n_].mean(0)), outward(v, tri, P(0, Y(80), Z(625)))])
    own_ = np.stack([np.concatenate([c[0] + (o - c[0]) * 0.6, o, c[0] + (o - c[0]) * 0.999]), np.concatenate([c[1] + (r - c[1]) * 0.6, r, c[1] + (r - c[1]) * 0.999])], 1)[f].reshape(-1, 2)
    vv, ff = v[f].reshape(-1, 3), np.arange(len(f) * 3).reshape(-1, 3)
    outl = list(zip(o, r))
    chart("pin", 192, 192, lambda q: mixed(mixed(mixed(RGB(0xD9A54A)[0], GOLD_LIT, smooth(np.sin(q.r * 0.9 + q.o * 0.7), 0.2, 0.7)), RGB(0x9A6A2C)[0], smooth(np.sin(q.r * 0.55 - q.o * 0.4 + 2), 0.5, 0.9) * 0.6), INK, 0.8 * (1 - smooth(inside(outl, q.o, q.r), 0.12, 0.4))))
    uvp = np.stack([(own_[:, 0] - o.min()) / np.ptp(o), (own_[:, 1] - r.min()) / np.ptp(r)], 1) * 0.9 + 0.05
    put("pin", vv, ff, np.clip(uvp, 0, 1), "pin", Weights(rig, len(vv)).add("Bip_C_Head", 1.0).done(), "gold", extra=dict(o=own_[:, 0], r=own_[:, 1]))


# ---------------------------------------------------------------- ears


# The ear as sheet 04 has it from the side (z, row): its outline, what is hollow, the shell, the ridge between.
HUMAN = []  # the base body's own ears, put by face()


def human_ears():
    """Round ears for her: the base body's, set where the elf's begin, with the drawing his have."""
    v, f = HUMAN
    on = np.unique(f)
    o, r, z = np.abs(off(v[on])), row(v[on]), zed(v[on])
    tz, tr = (z - z.min()) / np.ptp(z), (r - r.min()) / np.ptp(r)
    shell = np.polyval(np.polyfit(tz, o, 2), tz)
    v = v.copy()
    v[on] = XYZ(np.sign(off(v[on])) * (np.interp(tz, [0, 0.25, 0.6, 1], [39.4, 42, 45.4, 48.4]) + np.clip(o - shell, -4, 4) * 0.4), 97.5 + 23 * tr, 610 + 21.5 * tz + 2 * smooth(tz, 0.15, 0.7))
    drawn = round_ear(SKIN, SKIN_LOW, RGB(0xEDA9A4)[0])
    chart("ear", 300, 300, lambda q: drawn(99.6 + 32.3 * q.uv[:, 1], 600.2 + 25.4 * q.uv[:, 0]))
    uv = np.zeros((len(v), 2))
    uv[on] = np.stack([tz, tr], 1)
    for sg in (1, -1):
        us, inv = np.unique(f[np.sign(off(v[f]).mean(1)) == sg], return_inverse=True)
        n = unit(normals(v, f)[us] * 0.6 + unit(v[us] - XYZ(0, 100, 616)) * 0.4)
        put(f"ear{sg}", v[us], inv.reshape(-1, 3), uv[us], "ear", Weights(rig, len(us)).add("Bip_C_Head", 1.0).done(), "skin", n=n, keep=True)


def ears():
    if EARS == "elf":
        elf_ears(rig, put, chart, XYZ, SKIN, SKIN_LOW, OUTLINE)
    else:
        human_ears()

    if HAIR in ("pony", "back"):  # the hair leaves the head bare behind the ears: skin from there to the nape
        ro = np.linspace(84, 147, 14)
        t = curve([[84, 45, 572, 680], [97, 41.8, 574, 676], [108, 39.8, 576, 669], [118, 35.4, 579, 662], [127, 29.5, 585, 655], [137, 22.6, 593, 649.5], [147, 17.6, 602, 646]], ro)
        a = np.radians(np.linspace(78, 282, 49))
        m = (t[:, 1] + t[:, 2]) / 2
        v = XYZ(t[:, 0, None] * np.sin(a), ro[:, None], m[:, None] - (t[:, 2] - m)[:, None] * np.cos(a)).reshape(-1, 3)
        f = quads(49, 14)
        chart("skull", 128, 128, lambda q: mixed(np.repeat(SKIN[None], len(q.p), 0), mixed(NECK, SKIN_LOW, 0.5), 0.55 * smooth(row(q.p), 100, 118)))
        put("skull", v, outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1), np.full(len(f), Z(620))], 1)), grid_uv(49, 14), "skull", Weights(rig, len(v)).add("Bip_C_Head", 1.0).done(), "skin")
    # The head behind the jaw: neck and nape run on up under the hair.
    ro = np.linspace(106, 151, 12)
    v = rings([[106, 36, 604, 668], [120, 31, 605, 660], [132, 24.5, 607, 653], [142, 18.6, 610, 648], [151, 16.4, 611.5, 645.5]], ro, 32)
    chart("nape", 128, 128, lambda q: mixed(NECK, SKIN_LOW, smooth(row(q.p), 136, 112) * 0.6))
    around("nape", v, "nape", lambda p: Weights(rig, len(p)).add("Bip_C_Head", 1 - smooth(row(p), 138, 151)).add("Bip_C_Neck", smooth(row(p), 138, 151) + 1e-6).done(), "skin")


# ---------------------------------------------------------------- belt, coat, boots


def rings(table, rows, nu, sign=1, square=1.0):
    t = curve(table, np.asarray(rows, float))
    if t.shape[1] == 3:
        t = np.concatenate([np.zeros((len(t), 1)), t], 1)
    a = np.linspace(0, math.tau, nu + 1)
    e = 1 / np.broadcast_to(square, (len(t),))[:, None]
    sx, cz = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e
    m, h = (t[:, 2] + t[:, 3]) / 2, (t[:, 3] - t[:, 2]) / 2
    return XYZ(sign * (t[:, 0, None] + t[:, 1, None] * sx), np.asarray(rows, float)[:, None], m[:, None] - h[:, None] * cz)


def around(name, v, chart_, w, mat="cloth", closed=True):
    nv, nu = v.shape[:2]
    cen = np.repeat(v[:, :-1].mean(1) if closed else v.mean(1), nu, 0)
    p = v.reshape(-1, 3)
    f = quads(nu, nv)
    f = outward(p, f, cen[f].mean(1))
    put(name, p, f, grid_uv(nu, nv), chart_, w(p), mat)


def girdle(bv, bw, arm):
    hold = lambda p: near(rig, p, bv, bw, 8, arm < 0.05).done()
    # Rows of the belt's profile: the two gold rolls stand out from it.
    prof = [(333.5, -3), (334.2, 1.2), (336, 2.2), (338.5, 2.2), (340.2, 1.2), (340.6, 0.4), (350, 0.8), (360, 0.8), (361.4, 0.4), (361.8, 1.6), (363.6, 2.6), (366, 2.6), (367.6, 1.4), (368, -3)]
    v = rings(GIRDLE, [r for r, _ in prof], 72, square=1.12)
    c = P(0, 0, Z(609))
    out = unit((v - c) * P(1, 0, 1))
    v = v + out * np.array([k for _, k in prof])[:, None, None] * S

    def paint(q):
        k = q.uv[:, 1] * (len(prof) - 1)
        r = np.interp(k, np.arange(len(prof)), [r for r, _ in prof])
        c = np.repeat(BELT[None], len(r), 0) * (1.06 - 0.16 * smooth(r, 343, 360))[:, None]
        c = mixed(c, BELT * 1.6, line(r - 343.4, 0.35) * 0.4)
        c = gold(c, r - 337, 3.0, wiggle(off(q.p) * 0.09, 5))
        return gold(c, r - 364.7, 2.9, wiggle(off(q.p) * 0.09, 6))

    chart("belt", 1300, 120, paint)
    around("belt", v, "belt", hold)
    # The collar's ring of gold, open by a line in front.
    prof2 = [(153.5, -3), (152.5, 0.2), (152.8, 1.5), (156, 1.9), (159, 1.6), (159.6, 0.4), (159.8, -2)]
    v = rings(TRUNK, [155.0] * len(prof2), 48)
    v[..., 1] = (Y(np.array([r for r, _ in prof2]))[:, None] + (-(zed(v[0]) - 612) * 0.13 * -1)[None] * S)
    out = unit((v - P(0, 0, Z(628))) * P(1, 0, 1))
    v = v + out * np.array([k for _, k in prof2])[:, None, None] * S
    chart("collar", 700, 70, lambda q: mixed(gold(np.repeat(GOLD_LOW[None], len(q.uv), 0), (q.uv[:, 1] * 6 - 3) * 1.2, 2.6, wiggle(off(q.p) * 0.2, 1)), INK, line(off(q.p), 0.4) * (q.n[:, 2] < 0)))
    around("collar", v, "collar", lambda p: near(rig, p, bv, bw, 8, arm < 0.05).done())
    # The buckle: a disc in a ring.
    prof3 = [(0.01, 6.2), (4, 6.0), (7.4, 5.2), (8.6, 4.2), (9.3, 4.6), (10.6, 4.6), (11.6, 3.4), (12, -2)]
    a = np.linspace(0, math.tau, 41)
    v = np.stack([XYZ(k * np.sin(a), 351.5 - k * np.cos(a) * 1.02, 562 - h) for k, h in prof3])
    p = v.reshape(-1, 3)
    f = outward(p, quads(41, len(prof3)), P(0, Y(351.5), Z(575)))

    def disc(q):
        x, y = off(q.p), row(q.p) - 351.5
        k = np.hypot(x, y)
        c = mixed(GOLD * 0.98, GOLD_LIT, smooth(-(x * 0.5 + y), 0.5, 6) * 0.8)
        c = mixed(c, GOLD_LOW, smooth(x * 0.5 + y, 3, 8) * 0.6)
        c = mixed(c, RGB(0xFFF6D8)[0], (1 - smooth(np.hypot((x + 3) / 2.2, (y + 3.4) / 1.3), 0.8, 1.1)) * 0.9)
        return mixed(c, INK, line(k - 8.5, 0.4) * 0.8)

    chart("buckle", 200, 200, disc)
    uvb = np.stack([off(p) / 26 + 0.5, (row(p) - 351.5) / 26 + 0.5], 1)
    put("buckle", p, f, uvb, "buckle", near(rig, np.repeat(XYZ(0, 351.5, 563)[None], len(p), 0), bv, bw, 8, arm < 0.05).done(), "gold")


def coat(bv, bw, arm):
    # Her other clothes: few triangles, but the very same ones outside and in, or the lining shows through at a run.
    NU, NV, HIPS, SAME = (27, 23, 10, True) if OUTFIT else (57, 64, 24, False)
    k_, r_ = np.meshgrid(np.linspace(0, 1, NU), np.concatenate([np.linspace(361, 482, HIPS), np.linspace(490, HEM, NV - HIPS)]))

    def surface(k, r):
        t, k0 = curve(COAT, r), k
        if SHORT:  # only over the hip, and close to it
            k = 0.17 + 0.62 * k
            t = t - np.stack([0, 0, 1, 0, 0, 0] * np.ones((len(t), 6)) * (11 * smooth(r, 380, HEM))[:, None], 0)
        xf, zf, xs, zs, xb, zb = t.T
        m = 0.5
        a, b = np.clip(k / m, 0, 1) * math.pi / 2, np.clip((k - m) / (1 - m), 0, 1) * math.pi / 2
        e = 0.9
        x = np.where(k < m, xf + (xs - xf) * np.sin(a) ** e, xb + (xs - xb) * np.cos(b) ** e)
        z = np.where(k < m, zs - (zs - zf) * np.cos(a) ** e, zs + (zb - zs) * np.sin(b) ** e)
        # The front turns the corner on a slant, so its trim shows from the front and from the side.
        slant = 0.55 * (k < m) * smooth(r, 380, 480)
        x, z = x + (xf + (xs - xf) * k / m - x) * slant, z + (zf + (zs - zf) * k / m - z) * slant
        # Pleats, deeper to the hem.
        d = 1.9 * smooth(r, 470, 800) * np.sin(k * math.tau * 4.5 + 0.6)
        if SHORT:
            return x, z, r - 62 * smooth(r, 366, HEM) * (1 - np.sin(np.pi * np.clip(k0, 0, 1)) ** 0.8)
        return x + d * np.sin(np.pi * k), z - d * np.cos(np.pi * k), r - 5.5 * np.sin(np.pi * k) * smooth(r, 600, HEM)

    cols = np.linspace(0.04, 0.96, 5)
    down = tuple(366 + (HEM - 366) * k / 480 for k in (0, 94, 188, 282, 376, 464))
    KNOTS = [366 + (HEM - 366) * k / 480 for k in (0, 49, 142, 236, 330, 424)]

    def paint(q):
        k, r, z = q.uv[:, 0], q.r, zed(q.p)
        w = q.w  # how wide the cloth is here, px
        c = np.repeat(PLUM[None] * 0.9, len(k), 0)
        c = mixed(c, PLUM_LOW * 0.7, 0.9 * (1 - smooth(r, 380, 381)))
        # Long folds: broad, quiet stripes, as sheet 06 has them; now cut shapes that run out in a point, in three tones, as Elian's coat has them.
        if CUT_FOLDS:
            u_, rf = k * 200, np.interp(r, [380, HEM], [380, 846])  # a longer or shorter coat has the same folds, to its hem
            c = cut_folds(c, u_, rf, [[(48, 860), (66, 860), (62, 700), (53, 520), (50, 680)], [(116, 860), (134, 860), (128, 690), (119, 500), (116, 680)], [(62, 384), (82, 384), (78, 470), (72, 560), (66, 470)]], PLUM * 1.04, 0.8)
            c = cut_folds(c, u_, rf, [[(18, 860), (46, 860), (38, 720), (30, 570), (24, 440), (22, 580), (20, 730)], [(70, 860), (112, 860), (102, 740), (95, 610), (85, 420), (81, 560), (75, 710)], [(138, 860), (176, 860), (166, 720), (156, 580), (146, 450), (142, 590), (138, 730)], [(40, 384), (56, 384), (50, 440), (45, 520), (43, 440)], [(108, 384), (130, 384), (122, 460), (114, 570), (111, 460)], [(168, 384), (186, 384), (180, 460), (174, 550), (171, 460)]], PLUM_LOW * 0.96)
            c = cut_folds(c, u_, rf, [[(22, 860), (33, 860), (30, 740), (26, 610), (23, 740)], [(77, 860), (95, 860), (91, 740), (85, 580), (80, 720)], [(143, 860), (158, 860), (154, 740), (147, 610), (143, 740)]], PLUM_LOW * 0.76)
        for u, a, b, l in () if CUT_FOLDS else ((0.2, 0.012, 0.03, 430), (0.42, 0.03, 0.062, 450), (0.63, 0.02, 0.045, 480), (0.84, 0.03, 0.05, 440)):
            f = np.interp(r, [l, HEM], [a, b]) * smooth(r, l - 10, l + 160)
            d = k - u - 0.006 * np.sin(r * 0.012 + u * 9)
            c = mixed(c, PLUM_LOW * 0.92, (1 - smooth(np.abs(d), f, f + 0.004)) * smooth(r, l - 5, l + 5) * 0.8)
            c = mixed(c, PLUM_LOW * 0.6, line(d - f, 0.001, 0.0012) * smooth(r, l, l + 30) * 0.55)
        e = np.minimum(k, 1 - k) * w
        if not SHORT:
            c = gold(c, r - (HEM - 30), 1.6, 0.2)
        c = c + (gold(c, r - (HEM - 7.5), 7.3, wiggle(k * 9, 2)) - c)
        c = gold(c, e - 1.8, 2.8, wiggle(r * 0.02, 1))
        if SHORT:
            return c
        d = inside(HIP, z, r)
        c = mixed(c, LEG * 0.94, smooth(d, -0.3, 0.3))
        return mixed(c, INK, line(d, 0.55) * 0.85)

    def lining(q):
        c = mixed(LINING * 0.92, LINING * 0.7, smooth(q.r, 700, 420))
        c = mixed(c, LINING * 0.84, smooth(np.sin(q.uv[:, 0] * 28 + 1), 0.3, 0.6) * 0.5)
        return mixed(c, LINING * 1.2, line(q.r - (HEM - 14), 1, 0.6) * 0.6)

    chart("coat", 1150, 1250, paint)
    chart("lining", 220, 500, lining)
    ends = {}
    for s, sg in (("L", 1), ("R", -1)):
        x, z, r = surface(k_.ravel(), r_.ravel())
        v = XYZ(sg * x, r, z)
        f = quads(NU, NV)
        f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1), np.full(len(f), Z(625))], 1))
        wide = np.interp(r_.ravel(), r_[:, 0], np.linalg.norm(np.diff(v.reshape(NV, NU, 3), axis=1), axis=-1).sum(1) / S)
        n = normals(v, f)
        e = np.concatenate([k_.ravel()[:, None], r_.ravel()[:, None], wide[:, None], n], 1)
        k, r, wide, n = e[:, 0], e[:, 1], e[:, 2], unit(e[:, 3:])
        names = []
        for i, q in enumerate(cols):
            pts = [surface(np.array([q]), np.array([float(ro)])) for ro in down]
            names.append(rig.chain(f"Coat_{s}{i}_", [XYZ(sg * a[0], b[0] * 0 + ro, b[0]) for (a, b, _), ro in zip(pts, down)], "Bip_C_Hips"))
        w = Weights(rig, len(v))
        d = np.interp(r, KNOTS, np.arange(6))
        g = np.interp(k, cols, np.arange(5))
        for i in range(5):
            rig.column(names[i], "Bip_C_Hips", d, w, np.clip(1 - np.abs(g - i), 0, 1))
        ww = w.done()
        uv = np.stack([k, (r - 361) / (HEM - 361)], 1)
        put("coat" + s, v, f, uv, "coat", ww, n=n, extra=dict(r=r, w=wide), keep=SAME)
        ends[s] = names
        put("lining" + s, v - n * (0.0004 + 0.0026 * smooth(np.minimum(np.minimum(k, 1 - k) * wide, HEM - r), 0, 4))[:, None], f[:, ::-1], uv, "lining", ww, "liner", n=-n, extra=dict(r=r, w=wide), keep=SAME)
    if SHORT:
        return
    # From the side the sheets show the far panel's front before the near one's, on either side: again cloth that only its inside shows.
    def inner(q):
        c = mixed(LINING * 0.8, LINING * 0.6, smooth(np.sin(q.uv[:, 0] * 9 + 0.6), 0.1, 0.4))
        c = mixed(c, LINING * 0.5, smooth(q.r, 640, 420))
        c = gold(c, q.r - (HEM - 7.5), 7.3, wiggle(q.uv[:, 0] * 5, 2))
        return gold(c, (1 - q.uv[:, 0]) * q.w - 1.8, 2.8, wiggle(q.r * 0.02, 1))

    chart("inner", 180, 800, inner)
    ro, u = np.linspace(400, HEM, 40), np.linspace(0, 1, 9)
    x, z, _ = surface(np.zeros(len(ro)), ro)
    ahead = np.interp(ro, [400, 500, 846], [2, 13, 46])
    for s, sg in (("L", 1), ("R", -1)):
        v = XYZ(sg * (x[:, None] - 1.2 * u), ro[:, None], z[:, None] + 2 - (ahead + 2)[:, None] * u).reshape(-1, 3)
        f = quads(len(u), len(ro))
        inward = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])[0] * sg > 0  # she has her left at -x
        w = rig.column(ends[s][0], "Bip_C_Hips", np.interp(row(v), KNOTS, np.arange(6)))
        put("inner" + s, v, f if inward else f[:, ::-1], grid_uv(len(u), len(ro)), "inner", w.done(), "liner", n=np.repeat(P(sg, 0, 0)[None], len(v), 0), extra=dict(r=row(v), w=np.repeat(ahead + 2, len(u))))
    # The sheets draw the lining behind her legs from the front and from behind. Both are true with cloth that has one side only:
    # a web between the two back edges that shows from the front, one between the front edges that shows from behind.
    nu, ro = 25, np.linspace(392, HEM - 44, 40)
    u, r = np.meshgrid(np.linspace(-1, 1, nu), ro)
    for name, col, k, way in (("webback", 4, 0.985, -1), ("webfront", 0, 0.015, 1)):
        x, z, _ = surface(np.full(len(ro), k), ro)
        sag = 5 * np.cos(u * math.pi / 2) * smooth(r, 420, 800) * -way
        v = XYZ(x[:, None] * u, r + 4 * np.cos(u * math.pi / 2), z[:, None] + sag - way * 1.5).reshape(-1, 3)
        f = quads(nu, len(ro))
        flip = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])[2] * way < 0
        w, d, side = Weights(rig, len(v)), np.interp(r.ravel(), KNOTS, np.arange(6)), smooth(u.ravel(), -0.9, 0.9)
        rig.column(ends["L"][col], "Bip_C_Hips", d, w, side)
        rig.column(ends["R"][col], "Bip_C_Hips", d, w, 1 - side)
        put(name, v, f[:, ::-1] if flip else f, grid_uv(nu, len(ro)), "lining", w.done(), "liner", n=np.repeat(P(0, 0, way)[None], len(v), 0), extra=dict(r=r.ravel(), w=np.full(len(v), 90.0)))


def boots():
    ro = np.array([872, 880, 887, 893, 896, 899, 902, 905, 908, 911, 916, 921, 926, 931, 936, 941, 946.5, 952, 956, 960, 963, 966, 969, 972, 975, 978, 980.5, 983, 985, 987, 989, 990.5, 992, 993.5])

    def upper(q):
        r, z, o = row(q.p), zed(q.p), off(q.p) - 39.7
        c = BOOT * (0.84 + 0.2 * fold(q, "dark", 0.9))[:, None] * lit(q, 0.16)[:, None]
        c = mixed(c, INK, line(z - np.interp(r, [872, 905, 941, 960, 978], [621, 619, 612.5, 600, 583]) - 0.0, 0.35) * smooth(np.abs(q.n[:, 0]), 0.4, 0.8) * 0.6)
        # The toe's gold: horns at both sides, a dip in the middle.
        edge = np.interp(np.abs(o), [0, 1.2, 3, 7, 11, 13.6, 15.6, 17.4, 19, 22], [978.6, 977.6, 978.6, 979, 977, 971, 965, 967, 978, 992])
        low = np.interp(np.abs(o), [0, 4, 9, 14, 18, 22], [991.6, 991, 989.5, 987, 983, 976])
        tip = np.minimum(np.minimum(r - edge, low - r) * 0.8, np.minimum((607 - z) * 0.6, np.where(r > 981, 590 - z, 9)))
        shine = smooth(np.sin(o * 0.5 + r * 0.4), 0.3, 0.8)
        g = mixed(mixed(GOLD, GOLD_LIT, 0.65 * shine), GOLD_LOW, smooth(r - edge, 9, 13) * 0.45)
        c = mixed(c, INK, smooth(tip, -0.9, -0.4) * (q.n[:, 2] < 0.4))
        c = mixed(c, g, smooth(tip, -0.25, 0.25) * (q.n[:, 2] < 0.4))
        # The heel's.
        wing = np.maximum(pen([(4, 955), (11, 952), (14.5, 940)], np.abs(o), r, 2.3), pen([(3, 957), (8, 958), (11, 953)], np.abs(o), r, 1.6)) * (q.n[:, 2] > 0.1) * (z > 632)
        rim = np.maximum(pen([(4, 955), (11, 952), (14.5, 939)], np.abs(o), r, 2.9), pen([(3, 957), (8, 958), (11, 953)], np.abs(o), r, 2.2)) * (q.n[:, 2] > 0.1) * (z > 632)
        return mixed(mixed(c, INK, rim), mixed(GOLD, GOLD_LOW, smooth(r, 955, 962)), wing)

    chart("boot", 900, 560, upper)
    chart("sole", 160, 100, lambda q: mixed(SOLE_, SOLE_ * 1.5, 0.5 * smooth(q.n[:, 1], 0.2, 0.8)))
    for s, sg in (("L", 1), ("R", -1)):
        v = rings(BOOTS, ro, 48, sg, np.interp(ro, [930, 975], [1, 1.16]))
        t = curve(BOOTS, ro)
        thin = 1 - 0.24 * smooth(zed(v), 610, 655) * smooth(ro, 950, 975)[:, None]
        v[..., 0] = X(sg * t[:, 0])[:, None] + (v[..., 0] - X(sg * t[:, 0])[:, None]) * thin

        def held(p):
            r, z = row(p), zed(p)
            foot = smooth(r, 898, 932)
            toe = smooth(-z, -592, -576) * foot * smooth(r, 940, 965)
            return Weights(rig, len(p)).add(f"Bip_{s}_LowerLeg", 1 - foot).add(f"Bip_{s}_Foot", foot - toe).add(f"Bip_{s}_ToeBase", toe).done()

        around("boot" + s, v, "boot", held)
        # The jewel at the heel: four facets.
        back = lambda r_, o_: np.interp(r_, ro, t[:, 3]) - (1 - math.sqrt(1 - (o_ / 18) ** 2)) * 24
        g = np.array([(0, 936, back(936, 0) - 0.5), (8, 951, back(951, 8) + 1), (0, 965, 665.5), (-8, 951, back(951, 8) + 1), (0, 951.5, back(951, 0) + 5.5)])
        tri = np.array([(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)])
        p = XYZ(sg * 39.6 + g[:, 0], g[:, 1], g[:, 2])
        p, tri = p[tri].reshape(-1, 3), np.arange(12).reshape(-1, 3)
        tri = outward(p, tri, XYZ(sg * 39.6, 957, 640))
        uvj = np.stack([np.repeat([0.12, 0.37, 0.62, 0.87], 3), np.tile([0.3, 0.5, 0.7], 4)], 1) + np.tile([[-0.08, 0], [0.08, 0], [0, 0.1]], (4, 1))
        if s == "L":
            chart("jewel", 128, 64, lambda q: np.stack([GOLD, GOLD_LOW, GOLD, GOLD_LIT])[np.clip((q.uv[:, 0] * 4).astype(int), 0, 3)])
        put("jewel" + s, p, tri, uvj, "jewel", held(p), "gold")
        # Sole and arch, then the heel: rounded boxes from station to station.
        #        z, top, bottom, half width
        flat = [[555.1, 996, 996.4, 0.2], [555.2, 992, 1000.5, 4], [556.2, 991.5, 1001, 9], [558.5, 991.5, 1001, 13.6], [563, 991.5, 1001, 17.8], [570, 991.5, 1001, 20.8], [580, 991.5, 1001, 22], [595, 991.8, 1001, 21.4], [608, 992, 1001, 18.6], [613, 991.5, 1000, 17], [621, 984, 992.5, 14.8], [630, 973, 982.5, 13.2], [638, 966.5, 976, 12.4], [648, 961.5, 973, 12], [657, 959, 972, 11.4], [661.5, 958.5, 972, 9], [662.6, 959, 971, 5]]
        q = np.array(flat)
        shape = np.array([(-1, 0.12), (-0.94, 0), (0.94, 0), (1, 0.12), (1, 0.9), (0.93, 1), (-0.93, 1), (-1, 0.9), (-1, 0.12)])
        v = np.stack([XYZ(sg * (39.6 + shape[:, 0] * h), a + shape[:, 1] * (b - a), z) for z, a, b, h in flat])
        around("sole" + s, v, "sole", held)
        heel = [(966, 12, 639, 662), (972, 12, 639.5, 661.6), (986, 11.6, 640, 659.8), (1000.3, 11.2, 640.5, 658.2), (1000.9, 10.6, 641, 657.6), (1000.95, 0.1, 649, 650)]
        a = np.linspace(0, math.tau, 25)
        sq = lambda c: np.sign(c) * np.abs(c) ** 0.42
        v = np.stack([XYZ(sg * (39.6 + h * sq(np.sin(a))), r, (z0 + z1) / 2 - (z1 - z0) / 2 * sq(np.cos(a))) for r, h, z0, z1 in heel])
        around("heel" + s, v, "sole", held)


# ---------------------------------------------------------------- the face

FACEW = [[52, 47], [68, 45.5], [80, 44], [92, 42.3], [104, 39.6], [112, 37.4], [119, 35.2], [126, 31.8], [131, 28.4], [136, 23.8], [140, 18.8], [144.5, 11.6], [147.5, 6.4], [150, 2.6], [151, 0.8]]
#        row   the profile's edge in the side view, z
PROFILE = [[78, 571], [92, 572.5], [101, 575.4], [106, 574], [111, 571.4], [115, 568.4], [118.4, 566.4], [121.5, 569.6], [125, 573.4], [129, 573.6], [132, 575.4], [135, 575.8], [139, 579.4], [144, 580.6], [147.5, 581.6], [150, 584]]
# #248: her nose as sheet 04 has it from the side, a hollow bridge and the tip a little higher; the creator's women have it too.
PROFILE = sorted([q for q in PROFILE if not 101 < q[0] < 125] + [[106, 576.4], [109, 574.4], [112, 569.8], [114.5, 566.9], [116.6, 566.8], [118.4, 567.4], [121.5, 570.4]])
EYE = (20.6, 101.9)  # off, row
EYES = 1.07  # their size against the sheet's: at the game's distance they read smaller
IRIS = (6.1 * EYES, 6.75 * EYES)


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
    if CLEAN:  # its profile and jaw were straight pieces against the sky
        v, tri[skin[0]], along = rounder(v, tri[skin[0]])
        morph = along(morph)
    q = rig.head(v[np.unique(tri[skin[0]])])
    now = np.array([[k, np.abs(q[np.abs(row(q) - k) < 3, 0]).max() / S] for k in np.arange(54, 150, 4.0)])
    print("face, row: as it was, as drawn", [(int(k), int(h), int(np.interp(k, *np.array(FACEW).T))) for k, h in now[::2]])
    whites = rig.head(v[np.unique(tri[key("EyeWhite")])])
    ew = whites[whites[:, 0] < 0]
    print("eye as it was: off", off((ew.min(0) + ew.max(0)) / 2), "row", row((ew.min(0) + ew.max(0)) / 2), "half", np.ptp(ew, axis=0) / 2 / S)
    ey = row((ew.min(0) + ew.max(0)) / 2)

    def warp(p):
        p = rig.head(p)
        r = row(p)
        k = curve(FACEW, r)[..., 0] / np.interp(r, now[:, 0], now[:, 1])
        k = 1 + (np.clip(k, 0.78, 1.3) - 1) * smooth(r, 56, 74) * (1 - smooth(p[..., 2], -0.012, 0.022))
        out = p * np.stack([k, np.ones_like(k), np.ones_like(k)], -1)
        # The eyes where they are drawn, narrow, their outer corners high.
        g = np.exp(-(((np.abs(off(out)) - EYE[0]) / 19) ** 4) - ((r - ey) / 15) ** 4)
        out[..., 1] += g * (-(EYE[1] - ey) + (r - ey) * 0.15 + (np.abs(off(out)) - EYE[0]) * 0.07) * S
        # The nose's tip up to its row on the sheet: the base body's lies lower, and depth alone doesn't lift it.
        out[..., 1] += 1.6 * S * np.exp(-((off(out) / 7) ** 2) - ((row(out) - 119.5) / 4.6) ** 2) * (out[..., 2] < 0)
        # The profile to the sheet's: the nose thin, the rest over the breadth of the face.
        a, r = np.abs(off(out)), row(out)
        d = np.interp(r, side[:, 0], side[:, 1]) * smooth(r, 74, 84)
        nose = np.exp(-(((r - 114) / 8) ** 2))
        out[..., 2] += d * S * np.exp(-((a / (13 - 8 * nose)) ** 2)) * (out[..., 2] < 0)
        return out

    side = np.array([[0, 0], [999, 0]], float)
    q = warp(v)[np.unique(tri[skin[0]])]
    q = q[np.abs(off(q)) < 2.5]
    order = np.argsort(row(q))
    rr = np.arange(76, 151, 2.5)
    edge = np.array([zed(q[np.abs(row(q) - k) < 3.2]).min() if (np.abs(row(q) - k) < 3.2).any() else np.nan for k in rr])
    good = np.isfinite(edge)
    print("profile, row: as it was, as drawn", [(int(a), round(float(b)), round(float(np.interp(a, *np.array(PROFILE).T)))) for a, b in zip(rr[good][::4], edge[good][::4])])
    d = np.interp(rr[good], *np.array(PROFILE).T) - edge[good]
    side = np.stack([rr[good], np.convolve(np.pad(d, 1, "edge"), [0.25, 0.5, 0.25], "valid")], 1)
    v1 = warp(v)
    m1 = np.stack([warp(v + d) - v1 for d in morph])
    head = lambda n: Weights(rig, n).add("Bip_C_Head", 1.0).done()

    def piece(name, f, uv, chart_, mat, verts=None, n=None, m=None, **extra):
        used, inv = np.unique(f, return_inverse=True)
        vv = (v1 if verts is None else verts)[used]
        put(name, vv, inv.reshape(-1, 3), uv(vv) if callable(uv) else uv[used], chart_, head(len(used)), mat, None if n is None else n[used], (m1 if m is None else m)[:, used], extra={k: x[used] for k, x in extra.items()})

    # Skin. Its chart is the face from the front, laid where the game paints the blush (materials.ts): cheeks at its marks.
    PX = 13.17
    x0, y0 = 1024 - 48 * PX, 0.4245 * 4096 - (121.5 - 52) * PX
    cw, ch = int(96 * PX), int(104 * PX)
    F4 = SHEET[4]
    r, g, b = F4[..., 0], F4[..., 1], F4[..., 2]
    yy, xx = np.mgrid[0 : F4.shape[0], 0 : F4.shape[1]].astype(float)
    ok = (r > 215) & (r - b > 8) & (r - b < 52) & (r - g > 8) & (xx > 208) & (xx < 354) & (yy > 208) & (yy < 300)
    ok = shrink(ok, 1) | (np.hypot((xx - 281) / 20, (yy - 268) / 8) < 1) | (np.hypot((xx - 281) / 7, (yy - 238) / 12) < 1)
    tone = spread(F4, ok)

    def paint(q):
        o, r = off(q.p), row(q.p)
        a = np.abs(o)
        # Nose and mouth from the sheet, the rest a clean gradient in its colours.
        d = sample(tone, 280.8 + a * H4 * np.sign(o), r4(r))
        k = np.maximum(1 - smooth(np.hypot(o / 9.5, (r - 133.4) / 4), 0.75, 1), 1 - smooth(np.hypot(o / 3.4, (r - 120) / 6.2), 0.7, 1))
        c = np.repeat(SKIN[None], len(o), 0)
        c = mixed(c, SKIN_LOW, 0.62 * smooth(r, 93, 82))  # under the fringe
        if ALIVE:
            c = mixed(c, SKIN_LOW * [0.99, 0.95, 0.95], 0.85 * smooth(within(FRINGE, off(q.p) + 1.4, r - 3.6) - 0.6, -0.3, 0.3) * (1 - smooth(zed(q.p), 566, 574)))
        c = mixed(c, SKIN_LOW, 0.2 * smooth(a - curve(FACEW, r)[:, 0], -7, 0) * smooth(r, 84, 100) * (1 - smooth(r, 126, 138)))
        if not CLEAN:  # (seen from ahead, what lies under and behind the jaw is painted over its edge: there the light makes the shade)
            c = mixed(c, NECK, smooth(q.under, 0.72, 0.9) * smooth(r, 146, 149))  # beneath the jaw only
            c = mixed(c, mixed(NECK, SKIN_LOW, 0.4), smooth(zed(q.p), 604, 610) * smooth(r, 116, 122))  # behind the jaw it is neck
        c = c + (d - np.array([244, 226, 220.0])) * k[:, None] * 1.25
        # Round the eyes: rose above, the fold of the lid.
        ex, er = a - EYE[0], r - EYE[1]
        c = mixed(c, RGB(0xF3B9B0)[0], 0.5 * np.exp(-((ex - 2) / 11) ** 2 - ((er + 8) / 3.6) ** 2))
        c = mixed(c, RGB(0xF3B9B0)[0], 0.32 * np.exp(-((ex - 6) / 8) ** 2 - ((er - 8) / 3) ** 2))
        lid = er - curve([[-10.5, -4.1], [-6.3, -6.8], [-3.1, -8.0], [1, -8.7], [6, -8.5], [10, -7.8]], ex)[:, 0] * EYES
        c = mixed(c, RGB(0xB5625C)[0], line(lid, 0.36 * smooth(ex, 10, -3) + 0.12, 0.2) * smooth(ex, -10.6, -9.5) * (1 - smooth(ex, 5, 9.5)) * 0.85)
        c = mixed(c, RGB(0xFFF7F2)[0], np.exp(-((o / 1.4) ** 2) - ((r - 116.5) / 2.4) ** 2) * 0.6)  # light on the nose
        return c

    chart("face", cw, ch, paint, at=(int(x0), int(y0)))
    f = tri[skin[0]]
    n = unit(normals(v1, f) * 0.35 + unit(v1 - XYZ(0, 92, 628)) * 0.65)
    if CLEAN:  # one light tone to the jaw's edge: no soft shade that models the cheeks
        n = unit(normals(v1, f) * 0.12 + unit(v1 - XYZ(0, 92, 628)) * 0.88)
        below = -calm(v1, f, 1)[:, 1]
        n[:, 1] = np.where(below > 0.93, -0.9, np.maximum(n[:, 1], -0.08))
        n = unit(n)
    piece("face", f, lambda p: np.stack([0.5 + off(p) / 96, (row(p) - 52) / 104], 1), "face", "face", n=n, under=-calm(v1, f, 1)[:, 1])

    if EARS != "elf":
        ve, fe, _along = rounder(v, tri[skin[1]])
        HUMAN[:] = [warp(ve), fe]
    chart("white", 64, 128, lambda q: mixed(RGB(0xBFC1D6)[0], RGB(0xFCFCFE)[0], smooth(q.uv[:, 1], 0.3, 0.52)))
    piece("white", tri[key("EyeWhite")], lambda p: np.stack([np.clip(0.5 + off(p) / 100, 0, 1), np.clip((row(p) - 90) / 24, 0, 1)], 1), "white", "eye")

    def iris(q):
        x, y = (q.uv - 0.5).T * 2.24  # 1 at the rim
        k = np.hypot(x, y)
        night, deep, mid, low, glow = RGB(0x10283A, 0x1B4F6E, 0x2E80A2, 0x56BBC2, 0x9CE0D6)
        c = mixed(deep, mid, smooth(y, -0.6, 0.0))
        bay = 0.18 + 0.1 * np.cos(x * 7.5)  # the light half ends in scallops
        c = mixed(c, low, smooth(y - bay, -0.05, 0.08))
        c = mixed(c, glow, smooth(y - 0.52 - 0.1 * np.cos(x * 6), -0.08, 0.12) * 0.8)
        if ALIVE:
            c = mixed(c, RGB(0x173F63)[0], 0.8 * (1 - smooth(y + 0.1 - 0.08 * np.cos(x * 5), -0.03, 0.03)))
            c = mixed(c, RGB(0xC4F6EC)[0], smooth(y - 0.44 - 0.1 * np.cos(x * 6), -0.03, 0.04) * 0.9)
        c = mixed(c, mid, 0.5 * smooth(np.sin(np.arctan2(y - 0.1, x) * 14), 0.55, 0.9) * smooth(k, 0.45, 0.6) * (y < 0.4))
        p = np.hypot(x / 0.92, y - 0.16)
        c = mixed(c, RGB(0xA9E4E6)[0], (1 - smooth(np.abs(p - 0.30), 0.03, 0.07)) * smooth(y, -0.05, 0.25))
        c = mixed(c, night, 1 - smooth(np.hypot(x / 0.21, (y - 0.13) / 0.24), 0.92, 1.05))
        c = mixed(c, night, smooth(k + 0.05 * np.abs(x), 0.85, 0.93))
        c = mixed(c, night, 0.7 * smooth(y, -0.38, -0.62))  # the lash's shadow
        return np.concatenate([c, 255 * (1 - smooth(k, 0.98, 1.03))[:, None]], 1)

    # The light in both eyes comes from one side.
    def spark(q):
        x, y = q.ex * q.sg, q.er
        a = 1 - smooth(np.hypot((x - 3.6 + 0.25 * y) / 1.25, (y + 1.7) / 0.85), 0.85, 1.05)
        b = 0.75 * (1 - smooth(np.hypot((x + 3.9) / 0.8, (y - 1.7) / 0.8), 0.7, 1.1))
        return np.concatenate([np.full((len(x), 3), 255.0), 255 * np.maximum(a, b)[:, None]], 1)

    chart("iris", 320, 320, iris)
    f = tri[key("EyeIris")]
    v2, on = v1.copy(), np.unique(f)
    uv = np.full((len(v), 2), 0.5)
    for sg in (1, -1):
        k = on[np.sign(off(v2[on])) == sg]
        lo, hi = v2[k].min(0), v2[k].max(0)
        u = (v2[k] - (lo + hi) / 2) / ((hi - lo) / 2)
        v2[k, 0], v2[k, 1] = X(sg * EYE[0]) + u[:, 0] * IRIS[0] * 1.12 * S, Y(EYE[1] - 1.1 * EYES) + u[:, 1] * IRIS[1] * 1.12 * S
        uv[k] = np.stack([0.5 - u[:, 0] / 2, 0.5 - u[:, 1] / 2], 1)
    piece("iris", f, uv, "iris", "lash", v2, m=m1 * 0)
    im = np.asarray(base.image(next(p for p in mesh["primitives"] if "FaceMouth" in base.material(p))).resize((256, 256))).astype(np.float32)
    im = np.dstack([np.where(im[..., 3:] < 128, np.array([128.0, 44, 48]), im[..., :3])])
    chart("mouth", 256, 256, lambda q: sample(im, q.uv[:, 0] * 256, q.uv[:, 1] * 256))
    piece("mouth", tri[key("FaceMouth")], base.acc(one["attributes"]["TEXCOORD_0"]).astype(float), "mouth", "eye", v1 + P(0, 0, 0.0005))

    # Lashes and brows: drawn on cards that lie on the lids and go with them.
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
                low = row(v1[pick]) > EYE[1] + 3.4
                d = d + 1e-3 * (low[None] != (gy.ravel() > 2.9)[:, None])
            k = np.exp(-(d - d.min(1, keepdims=True)) / (2 * (1.7 * S) ** 2))
            k /= k.sum(1, keepdims=True)
            vv = np.stack([x, y, k @ v1[pick, 2] - lift], 1)
            f = outward(vv, quads(gx.shape[1], gx.shape[0]), P(x.mean(), y.mean(), 0.05))
            put(name + str(sg), vv, f, grid_uv(gx.shape[1], gx.shape[0]), name + str(sg) if solo else name, head(len(vv)), "lash", morph=np.einsum("nk,mkc->mnc", k, m1[:, pick]), extra=dict(ex=gx.ravel(), er=gy.ravel(), sg=np.full(gx.size, float(sg))))

    # The eye as traced from sheet 04, in units from its middle: e outward, r down.
    up = np.array([(-10.2, 0.9), (-8.9, -1.1), (-6.6, -3.5), (-3.5, -5.1), (0, -5.9), (2.9, -6.3), (7.4, -6.5), (10.6, -6.2), (12.8, -5.2), (16.8, -4.3)]) * EYES
    lo_ = np.array([(-10.2, 0.9), (-7.9, -0.3), (-5.8, -1.7), (-3.5, -2.8), (0.4, -3.5), (4.2, -3.5), (6.8, -3.3), (9, -2.7), (10.7, -2.2), (10.4, 0.2), (9.6, 2.1), (8.0, 3.9), (10.6, 1.5), (12.8, -0.4), (14.6, -2.7), (16.8, -4.3)]) * EYES

    def bow(p, n=60):
        t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        return curve(np.concatenate([t[:, None], p], 1), np.linspace(0, t[-1], n))

    lashes = [bow(up).tolist() + bow(lo_)[::-1].tolist()]
    def flick(a, c, tip, w):
        # A single hair: from the lid, bending, to a point.
        t = np.linspace(0, 1, 9)[:, None]
        m = (1 - t) ** 2 * np.array(a) + 2 * t * (1 - t) * np.array(c) + t**2 * np.array(tip)
        d = unit(np.gradient(m, axis=0))
        n = np.stack([-d[:, 1], d[:, 0]], 1) * w * (1 - t)
        return (m + n).tolist() + (m - n)[::-1].tolist()

    lashes += [(np.array(flick(*[np.array(p) for p in f[:3]], f[3])) * EYES).tolist() for f in (((10.2, -5.8), (11.5, -6.7), (13.0, -7.8), 0.55), ((5.6, -6.0), (6.8, -7.0), (8.0, -8.6), 0.6), ((0.8, -5.8), (1.3, -6.5), (1.5, -7.3), 0.3), ((-6.6, -3.2), (-8.8, -2.6), (-10.6, -1.2), 0.42), ((13.2, -4.6), (14.4, -5.6), (15.2, -6.4), 0.35))]
    E_ = lambda *q: [(x * EYES, y * EYES) for x, y in q]
    under = [E_((8.0, 3.9), (6.8, 5.1), (4.2, 5.8), (1.7, 6.0), (-2.8, 5.8), (-5.7, 5.2)), E_((6.9, 5.0), (8.2, 5.4)), E_((4.5, 5.8), (5.0, 6.7)), E_((9.4, 3.2), (10.2, 3.6)), E_((11.4, 1.6), (12.2, 1.8))]

    def lash(q):
        x, y = q.ex, q.er
        d = np.max([inside(p, x, y) for p in lashes], 0)
        a = smooth(d, -0.14, 0.14)
        l = np.min([to_line(np.array(p), x, y) for p in under], 0)
        a2 = (1 - smooth(l, 0.1, 0.32)) * (0.3 + 0.7 * smooth(x, 0, 5)) * 0.9
        c = mixed(RGB(0x2A1218)[0], RGB(0x5E2A2E)[0], 0.75 * np.exp(-(((x + 1.5) / 5) ** 2) - ((y + 4.6 - 0.05 * x * x) / 0.6) ** 2))
        return np.concatenate([mixed(RGB(0x6E3A3E)[0], c, a > a2), 255 * np.maximum(a, a2)[:, None]], 1)

    card("spark", ((-7, 7), (-5, 5)), 2.0, ("EyeIris",), 0.0016, spark, 18, solo=True)
    card("lash", ((-14, 19), (-11, 11)), 1.5, ("FaceEyeline", "FaceEyelash"), 0.0042, lash, 18)

    def brow(q):
        x, y = q.ex, q.er
        top = curve([[-11.1, -10.4], [-8.9, -12.1], [-4.7, -13.7], [1.7, -14.7], [6.5, -15.0], [15.1, -14.8]], x)[:, 0]
        low = curve([[-11.1, -10.3], [-9.2, -10.7], [-4.7, -12.2], [1.7, -13.8], [4, -14.6], [15.1, -14.6]], x)[:, 0]
        on = (x > -11.1) * (1 - smooth(x, 13, 15))
        body = smooth(np.minimum(y - top, low - y), -0.12, 0.12)
        edge_ = np.maximum(1 - smooth(np.abs(y - top), 0.1, 0.32), (1 - smooth(np.abs(y - low), 0.06, 0.24)) * (x < 4) * 0.8)
        c = mixed(RGB(0xC2A684)[0], RGB(0x6B5238)[0], edge_)
        return np.concatenate([c, 255 * (np.maximum(body * 0.85, edge_ * 0.9) * on)[:, None]], 1)

    card("brow", ((-14, 18), (-18, -8)), 1.6, ("FaceBrow",), 0.0015, brow, 16)


# ---------------------------------------------------------------- by the sea (#149): a one-piece, a wrapped skirt, flowers, gold

def underwear(bv, bw, arm, b):
    """What a hero wears before anything is chosen (#155): a plain top on two straps and plain briefs, soft cotton with a broad band."""
    CLOTH, CLOTH_LOW, BAND, SEAM = RGB(0x9A8FB4, 0x7C709C, 0xEFE9F4, 0x5C5078)
    r, a, z, f = row(bv), np.abs(off(bv)), zed(bv), b["f"]
    t = curve(TRUNK, r)
    back = smooth(z - (t[:, 1] + t[:, 2]) / 2, -6, 6)
    # Under the arms the edge is told by the depth, or it runs in steps there.
    side = smooth(a, 44, 54)
    over = np.interp(a, [0, 14, 26, 38, 50, 60], [227, 226, 222, 221, 225, 230]) * (1 - back) + np.interp(a, [0, 60], [240, 244]) * back
    over = over * (1 - side) + curve([[540, 222], [570, 226], [585, 243], [605, 253], [632, 255], [655, 249], [700, 242]], z)[:, 0] * side
    strap = np.minimum(4.6 - np.abs(a - np.interp(r, [188, 222], [35, 32])), np.minimum(232 - r, r - 150))  # it ends on the shoulder, or a scrap lies on the neck
    d_ = np.clip(6 - np.abs(r - over - strap), 0, None)
    top = np.minimum(np.maximum(r - over, strap) + d_ * d_ / 24, 285 - r)  # the strap grows out of the top in a curve
    sleeveless = (0.34 - b["along"]) * 60  # not by the weights: they end in steps under the arm
    top = np.minimum(top, sleeveless)
    waist = 389 + 4 * (1 - np.clip(a / 60, 0, 1) ** 2) * (1 - back)
    leg = np.interp(a, [0, 8, 20, 36, 52, 66, 76], [478, 466, 455, 441, 428, 418, 414]) * (1 - back) + np.interp(a, [0, 10, 30, 48, 62, 76], [485, 482, 474, 460, 441, 418]) * back
    low = np.minimum(np.minimum(r - waist, leg - r), sleeveless)

    def cotton(name, bands):
        def paint(q):
            r, o, g = row(q.p), off(q.p), q.g
            c = np.repeat(CLOTH[None], len(r), 0) * lit(q, 0.05)[:, None]
            a, fr = np.abs(o), 1 - smooth(q.n[:, 2], 0.0, 0.25)
            if name == "top":
                c = mixed(c, CLOTH_LOW, 0.8 * fr * smooth(r - np.interp(a, [0, 4, 12, 28, 42, 52, 60], [247, 261, 270, 273, 268, 256, 240]), -7, 6))
                c = mixed(c, CLOTH_LOW, 0.5 * fr * np.exp(-((a / (2.5 + 4 * smooth(r, 232, 262))) ** 2)) * smooth(r, 226, 246))
                for l in ([(6, 276), (14, 271.5), (26, 274)], [(52, 262), (46, 268), (38, 273)]):  # folds that gather at the band
                    c = mixed(c, SEAM, 0.16 * fr * pen(l, a, r, 1.4, 1.2))
            c = mixed(c, CLOTH_LOW, 0.55 * smooth(np.abs(q.n[:, 0]), 0.80, 0.86) * (r > 240))
            if name == "briefs":  # behind: each side a round form, its lower half in shade
                bk = smooth(q.n[:, 2], 0.0, 0.3)
                c = mixed(c, CLOTH_LOW, 0.62 * bk * smooth(r - curve([[0, 440], [6, 452], [16, 461], [30, 464], [44, 458], [56, 444], [70, 420]], np.clip(a, 0, 70))[:, 0], -1.6, 1.6))
                c = mixed(c, CLOTH_LOW, 0.6 * bk * smooth(0.2 + 2.2 * smooth(r, 412, 462) - a, -1.2, 1.2) * smooth(r, 408, 426))
            y = bands(r, a)
            c = mixed(c, BAND, smooth(y, -0.25, 0.25))
            c = mixed(c, SEAM, 0.7 * line(y, 0.3))
            return mixed(c, SEAM, 0.3 * smooth(3.4 - g, 0.0, 3.2) * (y < -0.5) * (r > 233))
        return paint

    for name, g, lift_, bands in (("top", top, 0.0034, lambda r, a: r - 277), ("briefs", low, 0.0034, lambda r, a: 397 + 4 * (1 - np.clip(a / 60, 0, 1) ** 2) - r)):
        n = b["n"]
        if name == "briefs":  # one plain, quiet surface from hip to hip
            k = (smooth(r, 418, 436) * smooth(a, 26, 12) * (1 - back))[:, None]
            n = unit(n + (unit(np.stack([bv[:, 0] * 3.0, np.full(len(bv), -0.12), np.full(len(bv), -1.0)], 1)) - n) * k)
            # The cloth spans from thigh to thigh: it does not follow what lies between them.
            rows = np.arange(420, 482, 6.0)
            edge = np.array([z[(np.abs(r - q) < 9) & (a > 17) & (a < 34) & (back < 0.6) & (arm < 0.1)].min() for q in rows])
            span = np.interp(r, rows, edge) - 0.6
            shift = np.where((r > 418) & (a < 24) & (back < 0.6), np.maximum(z - span, 0) * smooth(r, 418, 430) * (1 - smooth(r, 440, 458)), 0)
            at_ = bv - P(0, 0, 1) * (shift * S)[:, None]
            at_ = ease(at_, f, smooth(r, 420, 434) * (1 - smooth(r, 442, 456)) * smooth(a, 26, 16) * (1 - back), 10)
        else:
            at_ = bv
        ext = np.concatenate([b["uv"], n, np.clip(g, -9, 9)[:, None], bw], 1)
        sv, sw, sf = cut_along(at_ + b["n"] * (0 if DOLL else lift_), ext, f, g)
        chart(name, 900, 900, cotton(name, bands))
        ww = Weights(rig, len(sv))
        ww.w[:, : bw.shape[1]] = sw[:, 6:]
        # Where the cloth folds in between the thighs it gets no ink, or stray lines show there.
        inked = (row(sv)[sf].mean(1) < 436) | (np.abs(off(sv))[sf].mean(1) > 20)
        for part, on, mat in ((name, inked, "pale"), (name + "in", ~inked, "liner")):
            if on.any():
                put(part, sv, sf[on], sw[:, :2], name, ww.done(), mat, n=unit(sw[:, 2:5]), extra=dict(g=sw[:, 5]))
    g = np.maximum(top, low)
    bare_skin(bv, bw, b, g[f].min(1) > 4)


SEAS = dict(  # cloth, its shade, side panel, trim, skirt above, below, its folds, blossoms, their hearts
    ivory=(0xFCF8F2, 0xE6D4CE, 0xF1E8DE, 0xE0B25C, 0x62C6BA, 0x1F6C9C, 0x1A4F78, 0xFFF8F0, 0xF2BC5E),
    lagoon=(0x2B72A6, 0x1B5080, 0x46BCB4, 0xEAC678, 0x62C6BA, 0x1F6C9C, 0x1A4F78, 0xFFF8F0, 0xF2BC5E),
    coral=(0xE2655A, 0xB2444A, 0xF4966E, 0xF2D088, 0xFFC680, 0xDC586E, 0x9A3A5C, 0xFFF6EC, 0xF6C65A),
    midnight=(0x3A3666, 0x24204A, 0x6452AC, 0xD6DAEE, 0x8472CC, 0x2C2662, 0x191540, 0xEAE0FF, 0xF2D68A))
#        row   half width, front, back: the skirt
SKIRT = [[366, 64.5, 561, 657], [372, 67, 560.5, 659], [388, 76, 562, 665], [405, 83, 564, 671], [430, 90, 564, 681], [460, 94, 564, 686], [520, 98, 563.5, 689], [600, 104, 562.5, 693], [700, 113, 561, 700], [850, 127, 554, 709]]


def bare_skin(bv, bw, b, under, shod=False):
    """Her own skin with feet, toes and nails, but for the triangles `under` her clothes. `shod`: no feet."""
    full = Weights(rig, len(bv))
    full.w[:, : bw.shape[1]] = bw
    r, f = row(bv), b["f"]

    # Her own skin wherever the cloth leaves it.
    def bare(q):
        r, o, z, t = row(q.p), off(q.p), zed(q.p), q.arm
        a, nz = np.abs(o), q.n[:, 2]
        fr = 1 - smooth(nz, -0.1, 0.2)
        c = np.repeat(SKIN[None], len(r), 0)
        c = mixed(c, mixed(NECK, SKIN_LOW, 0.4), smooth(r, 158, 146) * (t < 0))
        c = mixed(c, SKIN_LOW, 0.4 * smooth(q.n[:, 1], 0.0, -0.55) * (t > 0))  # the arm's underside
        c = mixed(c, SKIN_LOW, 0.55 * fr * pen([(24, 190), (40, 187.5), (57, 188)], a, r, 0.7, 0.5) * (t < 0.2))  # collarbone
        if BASE:  # waist and back, a few quiet lines
            on = t < 0.05
            back, leg = (1 - fr) * on, r > 470
            d_ = a - curve(LEGS, np.maximum(r, 440))[:, 0]
            say = lambda c, x, k, *shapes: forms(c, x, r, shapes, SKIN_LOW, k, 4.0)  # soft: they are roundings, not marks
            # The midriff: long soft forms in a light from above, a valley down the middle, the waist's sides.
            dark, lit_ = relief(a, r, [(12, 311, 11.5, 21, 0.44, 2.4), (11.5, 346, 11, 19, 0.36, 2.4), (33, 322, 11, 40, 0.34, 2.2), (9, 382, 15, 20, 0.26, 2.2)], 0.75)
            c = mixed(c, SKIN_LOW, np.clip(0.85 * dark, 0, 0.85) * fr * on * smooth(r, 284, 298))
            c = mixed(c, np.array([255.0, 249, 245]), 0.6 * lit_ * fr * on * smooth(r, 284, 298))
            c = mixed(c, SKIN_LOW, 0.5 * fr * on * np.exp(-((o / 2.6) ** 2)) * smooth(r, 288, 304) * (1 - smooth(r, 346, 358)))
            c = say(c, o, 0.3 * fr * on, [(-0.6, 290), (0.6, 290), (1.6, 318), (0.6, 352), (-0.6, 352), (-1.6, 318)])
            c = say(c, a, 0.24 * fr * on, [(24, 291), (27, 305), (28, 325), (25, 350), (17, 376), (22, 348), (24.5, 322)],
                    [(60, 362), (52, 376), (38, 392), (46, 388), (57, 377)],  # the hip bone
                    [(5, 192.5), (22, 187), (46, 184), (24, 190)])  # the collarbone
            c = say(c, a, 0.6 * back, [(17, 212), (21, 234), (38, 249), (56, 245), (39, 255), (22, 246)])
            dark, _l = relief(a, r, [(33, 449, 34, 40, 0.9, 2.6)], 0.3)  # the seat: two rounds, softly shaded, the fold comes after
            c = mixed(c, SKIN_LOW, np.clip(0.8 * dark, 0, 0.8) * smooth(nz, 0.0, 0.3) * on * smooth(r, 392, 425))
            c = mixed(c, SKIN_LOW, 0.75 * smooth(nz, 0.0, 0.3) * on * pen([(x_, 491 - 0.0145 * (x_ - 21) ** 2) for x_ in range(5, 64, 4)], a, r, 2.0, 1.6))  # the fold under it, kept
            c = say(c, d_, 0.42 * leg * fr, [(25, 505), (24, 560), (14, 640), (19, 566)])  # the thigh's one long line
            c = say(c, d_, 0.45 * leg * (1 - fr), [(-17, 772), (0, 790), (17, 768), (8, 806), (0, 812), (-8, 806)])
            # As on her sheet: the collarbones, a fine line with a soft shade beneath, the pit between them, the fold before the arm.
            deep = SKIN_LOW * [0.93, 0.84, 0.82]
            front = fr * (t < 0.3)
            c = mixed(c, SKIN_LOW, 0.55 * front * pen([(7, 194), (24, 192.5), (42, 190), (58, 190.5)], a, r, 2.6, 2.4))
            c = mixed(c, deep, 0.85 * front * pen([(5, 191.5), (13, 190.6), (26, 188.6), (42, 186), (58, 187)], a, r, 0.75, 0.45))
            c = mixed(c, deep, 0.6 * front * pen([(3.2, 182), (3.6, 188), (6, 192)], a, r, 0.7, 0.6))
            c = mixed(c, deep, 0.7 * front * pen([(65, 214), (62, 224), (60.5, 234)], a, r, 0.8, 0.5))
            c = mixed(c, SKIN_LOW * 0.92, 0.9 * fr * on * pen([(0, 358), (0.2, 361), (0, 364.5)], o, r, 0.8, 0.3))  # the navel
            c = mixed(c, SKIN_LOW, 0.5 * (1 - fr) * on * pen([(0, 205), (0.4, 290), (0, 372)], o, r, 0.9, 0.5))
        c = mixed(c, SKIN_LOW, 0.4 * np.exp(-(((t - 0.98) / 0.07) ** 2)) * smooth(nz, 0, 0.6))  # the elbow
        c = mixed(c, SKIN_LOW, 0.35 * np.exp(-(((t - 0.12) / 0.14) ** 2)) * (t > 0) * smooth(np.abs(q.n[:, 0]), 0.3, 0.9))  # a little sun on the shoulder
        d = a - np.interp(r, [640, 690], [38.3, 42])
        c = mixed(c, SKIN_LOW, 0.42 * fr * np.exp(-((d / 11) ** 2) - ((r - 662) / 13) ** 2))  # the knee
        for l in ([(-9, 676), (-3, 681), (5, 679)], [(-10, 645), (-8, 655), (-10, 664)]):
            c = mixed(c, SKIN_LOW * 0.94, 0.7 * fr * pen(l, d, r, 0.4, 0.3))
        c = mixed(c, SKIN_LOW, 0.4 * smooth(nz, 0.3, 0.8) * np.exp(-(((r - 662) / 7) ** 2)))
        # Feet: rosy toes, a line between each, small nails.
        toe = smooth(z, 578, 562) * (r > 925)
        c = mixed(c, SKIN_LOW, 0.12 * toe)
        c = mixed(c, SKIN_LOW, 0.4 * smooth(z, 650, 662) * (r > 930))
        c = mixed(c, SKIN_LOW, 0.5 * np.exp(-((np.hypot((z - 632) / 7, (r - 926) / 8) - 1) ** 2) / 0.12) * smooth(r, 924, 932) * smooth(np.abs(q.n[:, 0]), 0.6, 0.9))  # under the ankle bone
        c = mixed(c, SKIN_LOW, 0.5 * smooth(q.n[:, 1], -0.2, -0.7) * (r > 930))
        return c

    if BASE and not WEAR:
        bare = hand.painted("seraphine", bare)
    model.forms = lambda q: bare(q) / SKIN
    chart("body", *([1100 if shod else 1500] * 2), bare)
    feet_ = r[f].min(1) > 884
    if shod:
        put("bare", bv, f[~under & ~feet_], b["uv"], "body", full.done(), "skin", n=b["n"], extra=dict(arm=b["along"]))
        return
    for name, on, most in (("bare", ~under & ~feet_, None), ("feet", feet_, 1900)):
        put(name, bv, f[on], b["uv"], "body", full.done(), "skin", n=b["n"], extra=dict(arm=b["along"]), keep=most or False)

    # Toes: rounded, side by side, each with a small nail.
    def toes(q):
        y, a = q.uv[:, 1], (q.uv[:, 0] - 0.5) * math.tau  # 0 at the root, 1 at the tip; 0 on top
        c = mixed(np.repeat(SKIN[None], len(y), 0), SKIN_LOW, 0.12 + 0.4 * smooth(y, 0.45, 1.0))
        return mixed(c, SKIN_LOW, 0.6 * smooth(np.abs(a), 1.25, 1.9) * smooth(y, 0.25, 0.6))

    def nail(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1] * 2 - 1  # y 1 at the tip
        d = np.hypot(x, y)
        c = mixed(np.array([250.0, 196, 192]), np.array([255.0, 226, 220]), smooth(y, 0.5, -0.75))
        c = mixed(c, np.array([255.0, 250, 246]), 0.9 * smooth(np.hypot((x + 0.3) / 0.26, (y - 0.1) / 0.5), 1.05, 0.9))
        return mixed(c, np.array([206.0, 134, 128]), smooth(d, 0.84, 0.93))

    chart("nail", 96, 96, nail)

    chart("toe", 224, 224, toes)
    foot = lambda p: near(rig, p, bv, bw, 6, r > 930).done()
    skin_ = np.where(r > 920)[0]

    def into_foot(p, n, y):
        """At its root a toe is lit as the foot under it, so no edge shows there."""
        d = np.linalg.norm(p[:, None] - bv[skin_][None], axis=2)
        w_ = np.exp(-((d / 0.006) ** 2)) + 1e-9 / (d + 1e-6)
        return unit(n + (unit(w_ @ b["n"][skin_]) - n) * (1 - smooth(y, 0.3, 0.72))[:, None])

    #                off, width, height, tip, root
    for i, (o_, wd, hg, tip, root) in enumerate([(28.6, 6.0, 5.6, 541, 574), (38.0, 3.9, 4.6, 542.5, 577), (45.2, 3.6, 4.4, 547, 580), (51.9, 3.4, 4.2, 552.5, 583), (58.0, 3.3, 4.0, 559, 587)]):
        for sg in (-1, 1):
            def place(t_, a_, out=0.0):
                """A point of the toe: 0 its root to 1 its tip, a turn from its top, px off its surface."""
                y = 1 - (1 - t_) ** 1.5
                fat = np.sqrt(np.clip(1 - np.clip((y - 0.72) / 0.28, 0, 1) ** 2.2, 0, 1)) * (0.88 + 0.14 * np.exp(-(((y - 0.7) / 0.2) ** 2)))
                mid = 975.6 - hg - 5.2 * (1 - y) ** 1.6 - 1.2 * np.exp(-(((y - 0.4) / 0.2) ** 2))
                return XYZ(sg * (o_ + (wd * fat + out) * np.sin(a_) + 1.5 * (1 - y) * (0.3 if i else 0.0)), mid - (hg * fat + out) * np.cos(a_), root + (tip - root) * y), y

            v, y = place(*np.meshgrid(np.linspace(0, 1, 9), np.linspace(-math.pi, math.pi, 15), indexing="ij"))
            p, q = v.reshape(-1, 3), quads(15, 9)
            put(f"toe{i}{sg}", p, q := outward(p, q, np.repeat(v.mean(1), 15, 0)[q].mean(1)), grid_uv(15, 9), "toe", foot(p), "skin", n=into_foot(p, normals(p, q), y.ravel()), keep=True)
            # The nail: a small plate that lies on the toe.
            ro, tu = np.meshgrid(np.array([0.0, 0.55, 1.0]), np.linspace(0, math.tau, 15), indexing="ij")
            nx, ny = ro * np.sign(np.sin(tu)) * np.abs(np.sin(tu)) ** 0.8, ro * np.sign(np.cos(tu)) * np.abs(np.cos(tu)) ** 0.8
            nv, _y = place(0.625 + 0.135 * ny, nx * (0.62 if i == 0 else 0.7), 0.42 - 0.25 * ro**3)
            np_, nf = nv.reshape(-1, 3), quads(15, 3)
            nf = nf[np.array([len(np.unique(np.round(np_[g], 7), axis=0)) == 3 for g in nf])]
            put(f"nail{i}{sg}", np_, outward(np_, nf, np.repeat((np_.mean(0) - P(0, 0.01, 0))[None], len(nf), 0)), np.stack([nx.ravel() * 0.5 + 0.5, ny.ravel() * 0.5 + 0.5], 1), "nail", foot(np_), "nail" if BASE else "liner", keep=True)


def seaside(bv, bw, arm, b):
    SUIT, SUIT_LOW, PANEL, TRIM, HIGH, LOW, FOLDED, PETAL, HEART = RGB(*SEAS[DYE])
    trim = lambda c, d, half: mixed(mixed(c, mixed(TRIM * 0.45, INK, 0.3), line(d, half + 0.45)), mixed(mixed(TRIM, np.array([255.0, 244, 214]), smooth(-d / half, 0.1, 0.75) * 0.55), TRIM * 0.8, smooth(d / half, 0.35, 0.95) * 0.7), line(d, half))
    full = Weights(rig, len(bv))
    full.w[:, : bw.shape[1]] = bw
    r, a, z, f = row(bv), np.abs(off(bv)), zed(bv), b["f"]
    t = curve(TRUNK, r)
    front = 1 - smooth(z - (t[:, 1] + t[:, 2]) / 2 - 2, -3, 3)

    # How far within the garment a point is, px: a high neck that closes behind it, free shoulders, legs like short trousers.
    half = np.interp(r, [150, 172, 180, 190, 204, 220, 236, 260], [22, 22, 25, 30, 38, 47, 54, 54])
    before = np.minimum(half - a, r - 161)
    collar = 6 - np.abs(r - 167)
    # Under the arm the edge is told by its depth: the side is too upright there for a width to say where it runs.
    under_arm = r - curve([[530, 224], [540, 229], [548, 238], [558, 248], [572, 256], [592, 260.5], [612, 262], [700, 263]], z)[:, 0]
    g = np.minimum(np.maximum(before * front + collar * (1 - front), under_arm), 506 + 5 * np.cos(np.clip((a - 44) / 40, -1.5, 1.5) * 2) - r)
    g = np.minimum(g, (0.3 - arm) * 40)
    ext = np.concatenate([b["uv"], b["n"], np.clip(g, -9, 9)[:, None], bw], 1)
    sv, sw, sf = cut_along(bv + b["n"] * 0.0036, ext, f, g)

    def cloth(q):
        r, o, z = row(q.p), off(q.p), zed(q.p)
        a, nz = np.abs(o), q.n[:, 2]
        fr = 1 - smooth(nz, 0.0, 0.25)
        c = np.repeat(SUIT[None], len(r), 0) * lit(q, 0.06)[:, None]
        turn_ = np.arctan2(a, np.abs(z - 612)) - np.interp(r, [250, 330, 400], [1.02, 0.98, 1.05])
        side = turn_ * np.interp(r, [250, 330, 400], [62, 46, 72])
        c = mixed(c, PANEL, smooth(side, -0.3, 0.3) * (r > 246))
        # The soft shade her other clothes have too: under the bust, at the waist's sides.
        bs = np.interp(a, [0, 9, 25, 43, 53, 61], [276, 275, 271, 262, 266, 288])
        c = mixed(c, SUIT_LOW, 0.55 * fr * smooth(r - bs, -0.5, 0.5) * smooth(r, 300, 284))
        c = mixed(c, SUIT_LOW, 0.5 * smooth(a - np.interp(r, [290, 325, 372], [43, 36, 52]), -0.4, 0.4) * smooth(r, 288, 300) * (nz < 0.4))
        for l in ([(6, 178), (12, 190), (15, 206)], [(16, 177), (23, 188), (29, 200)], [(2, 180), (4, 196), (5, 214)], [(47, 250), (39, 243), (30, 243)]):
            c = mixed(c, SUIT_LOW, 0.8 * fr * pen(l, a, r, 0.6))
        # Seams from the neck down to the waist, one down each side.
        seam = a - curve([[172, 13], [200, 25], [232, 35], [262, 35], [290, 28], [325, 22.5], [372, 28]], np.clip(r, 172, 372))[:, 0]
        c = np.where((fr > 0.5)[:, None], trim(c, seam, 0.75), c)
        c = np.where((r > 247)[:, None], trim(c, side, 0.75), c)
        return trim(c, q.g - 1.5, 1.6)

    chart("sea", 1800, 1800, cloth)
    ww = Weights(rig, len(sv))
    ww.w[:, : bw.shape[1]] = sw[:, 6:]
    put("onepiece", sv, sf, sw[:, :2], "sea", ww.done(), "pale", n=unit(sw[:, 2:5]), extra=dict(g=sw[:, 5]))

    under = (g[f].min(1) > 12) | ((r[f].min(1) > 268) & (r[f].max(1) < 480) & (arm[f].max(1) < 0.1))  # hidden for good
    bare_skin(bv, bw, b, under)

    # The skirt: wound once round her and tied on her left hip; its two ends part toward the hem.
    NU, NV, OPEN = 73, 21, math.radians(33)
    k_, u_ = np.meshgrid(np.linspace(0, 1, NU), np.linspace(0, 1, NV))
    k, u = k_.ravel(), u_.ravel()

    # Fuller than a round at its corners, where the thighs are. Turns are counted by the length of the cloth, or the blossoms stretch front and back.
    FULL = 0.72
    fuller = lambda a: (np.sign(np.sin(a)) * np.abs(np.sin(a)) ** FULL, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** FULL)
    folds_ = lambda k: k * math.tau * 10 + 1.5 * np.sin(k * math.tau * 2 + 0.5) + 0.8 * np.sin(k * math.tau * 5 + 2)
    turns = np.linspace(-math.tau, 2 * math.tau, 3 * 7200 + 1)
    fx, fz = fuller(turns)
    long_ = np.concatenate([[0], np.cumsum(np.hypot(np.diff(fx), 0.64 * np.diff(fz)))])

    def skirt(k, u):
        hem = 846 - 64 * np.exp(-k / 0.05) - 40 * np.exp(-(1 - k) / 0.05) - 5 * np.sin(k * math.tau * 3 + 1)
        r = 368 + (hem - 368) * u
        w, zf, zb = curve(SKIRT, r).T
        # From the slit back round to it; both ends lean away from each other below.
        a0 = OPEN + 0.02 + 0.34 * u**1.3
        a1 = a0 + math.tau - 0.04 - 0.54 * u**1.3 + 0.16 * (1 - u) ** 2
        s0, s1 = np.interp(a0, turns, long_), np.interp(a1, turns, long_)
        a = np.interp(s0 + (s1 - s0) * k, long_, turns)
        pleat = (1.2 + 3.4 * smooth(u, 0.05, 0.9)) * np.sin(folds_(k)) * smooth(u, 0.0, 0.35)
        lift_ = 2.2 * k + pleat + 3 * smooth(u, 0.5, 1) * np.sin(k * math.tau * 3)
        w, d, m = w + lift_, (zb - zf) / 2 + lift_, (zf + zb) / 2
        sx, cz = fuller(a)
        return w * sx, r, m - d * cz

    x, rr, zz = skirt(k, u)
    v = XYZ(x, rr, zz)
    sfc = quads(NU, NV)
    sfc = outward(v, sfc, np.stack([np.zeros(len(sfc)), v[sfc][..., 1].mean(1), np.full(len(sfc), Z(618))], 1))
    n = normals(v, sfc)
    # Round the hips a ring of bones that the game moves (OpenSkirt.ts): with the thighs while she stands and walks, or a raised
    # knee comes through; round to the back when she runs. Chains swing from the knee down.
    cols, down = np.linspace(0.0, 1.0, 14), (0.58, 0.72, 0.85, 0.98)
    fans = [rig.chain(f"Fan{i}_", [XYZ(*skirt(np.array(q), np.array(0.3)))], "Bip_C_Hips")[0] for i, q in enumerate(cols)]
    names = [rig.chain(f"Coat_S{i}_", [XYZ(*skirt(np.array(q), np.array(y))) for y in down], fans[i]) for i, q in enumerate(cols)]
    w = Weights(rig, len(v))
    d, c_ = np.interp(u, [0.52, 0.66, 0.79, 0.93], np.arange(4)), np.interp(k, cols, np.arange(14))
    for i in range(14):
        rig.column(names[i], fans[i], d, w, np.clip(1 - np.abs(c_ - i), 0, 1))
    a_ = smooth(u, 0.02, 0.15)[:, None]
    w.w = near(rig, v, bv, bw, 24, arm < 0.05).w * (1 - a_) + a_ * w.w
    ww = w.done()

    rnd = np.random.default_rng(12)
    bloom = []  # where the blossoms lie: along, down (px of the cloth), size, turn
    for i in range(900):
        y = rnd.uniform(0.2, 0.93)
        p = (rnd.uniform(8, 652), y * 478, rnd.uniform(15, 21) * (0.62 + 0.45 * y), rnd.uniform(0, 7))
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) > (p[2] + q[2]) * (1.75 - 0.6 * y) for q in bloom):
            bloom.append(p)

    def flowered(q):
        k, u = q.uv.T
        x, y = k * 660, u * 478
        c = mixed(HIGH, LOW, smooth(u, 0.12, 0.98))
        fold_ = np.sin(folds_(k) - 0.9)
        # Each fold starts as a point below the waist, some higher, some lower, and widens toward the hem.
        thin = 0.62 - 0.4 * u + 0.22 * np.sin(k * math.tau * 3 + 1) + 0.9 * np.exp(-u / (0.13 + 0.07 * np.sin(k * math.tau * 4)))
        c = mixed(c, mixed(c, FOLDED, 0.42), smooth(fold_ - thin, -0.04, 0.04))
        c = mixed(c, np.clip(c * 1.13 + 8, 0, 255), smooth(-fold_ - thin * 0.5, 0.52, 0.6) * smooth(u, 0.05, 0.2) * 0.6)
        # Folds that gather at the knot.
        for e in (0.0, 1.0):
            for h, to in ((0.05, 0.22), (0.1, 0.16), (0.16, 0.1)):
                c = mixed(c, mixed(c, FOLDED, 0.55), pen([(abs(e - 0.004) * 660, 8 + 60 * h), (abs(e - h * 0.6) * 660, 14 + 160 * h), (abs(e - h * 1.5) * 660, 478 * to)], x, y, 1.5, 0.5))
        for bx, by, size, turn_ in bloom:
            dx, dy = x - bx, y - by
            on = np.abs(dx) + np.abs(dy) < size * 1.6
            if not on.any():
                continue
            dx, dy = dx[on], dy[on]
            h, an = np.hypot(dx, dy) / size, np.arctan2(dy, dx) + turn_
            petal = np.cos(an * 2.5) ** 2
            edge = 0.36 + 0.64 * petal**0.42 - 0.1 * np.exp(-((np.cos(an * 2.5) ** 2 - 1) ** 2) / 0.004)
            m = np.repeat(PETAL[None], len(h), 0)
            m = mixed(m, mixed(PETAL, HEART, 0.55), smooth(h, 0.5, 0.12))
            m = mixed(m, mixed(PETAL, LOW, 0.35), line(np.abs(np.sin(an * 2.5)) * h * size, 0.5, 0.4) * smooth(h, 0.75, 0.3) * 0.6)
            m = mixed(m, HEART, 1 - smooth(h, 0.13, 0.17))
            c[on] = mixed(mixed(c[on], mixed(LOW, INK, 0.25), (1 - smooth(h - edge, 0.02, 0.09)) * 0.45), m, 1 - smooth(h - edge, -0.03, 0.02))
        e = np.minimum(k, 1 - k) * 660
        c = trim(c, e - 2.2, 2.4)
        c = np.where((e > 5)[:, None], trim(c, y - 478 + 17, 1.1), c)
        return trim(c, y - 478 + 5, 5.2)

    chart("skirt", 1650, 1160, flowered)
    uv = np.stack([k, u], 1)
    put("skirt", v, sfc, uv, "skirt", ww, n=n, keep=True)
    chart("skirtin", 200, 300, lambda q: mixed(mixed(HIGH, PETAL, 0.35), mixed(LOW, PETAL, 0.25), smooth(q.uv[:, 1], 0.1, 0.95)) * (0.9 + 0.08 * np.sin(q.uv[:, 0] * 70))[:, None])
    put("skirtin", v - n * 0.0022, sfc[:, ::-1], uv, "skirtin", ww, "liner", n=-n, keep=True)  # the very triangles of the outside, or one shows through the other
    # The roll at the waist, and the two short ends of the knot.
    hold = lambda p: near(rig, p, bv, bw, 8, arm < 0.05).done()
    prof = [(362.5, -3), (361.5, 2), (363.5, 5.4), (368, 7), (373, 6.2), (376.6, 3.6), (377.5, -2)]
    ring = rings([[q[0], *q[1:]] for q in SKIRT], [r for r, _ in prof], 56, square=1 / FULL)
    out = unit((ring - P(0, 0, Z(609))) * P(1, 0, 1))
    chart("roll", 900, 60, lambda q: mixed(mixed(HIGH, FOLDED, 0.12), mixed(HIGH, FOLDED, 0.5), smooth(np.sin(q.uv[:, 0] * 190 + q.uv[:, 1] * 5), 0.55, 0.75)))
    around("roll", ring + out * np.array([h for _, h in prof])[:, None, None] * S, "roll", hold)
    knot = np.array([38.0, 371, 559.5])  # off, row, z

    def ribbon(name, line_, wide, chart_, uvs=1.0):
        """A strip of cloth along points (off, row, z), as wide as told, seen from both sides."""
        q = np.array(line_, float)
        t = np.linspace(0, len(q) - 1, 16)
        c = np.stack([np.interp(t, np.arange(len(q)), q[:, i]) for i in range(3)], 1)
        c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
        w_ = np.interp(t / t[-1], np.linspace(0, 1, len(wide)), wide)
        e = np.linspace(-1, 1, 5)
        flat = np.stack([c[:, 0, None] + w_[:, None] * e * 0.94, np.repeat(c[:, 1, None], 5, 1) + w_[:, None] * e * 0.3, c[:, 2, None] + 1.2 * e**2 + w_[:, None] * e * 0.3], -1).reshape(-1, 3)
        for sd in (1, -1):
            p = XYZ(flat[:, 0], flat[:, 1], flat[:, 2] - 0.7 * sd)
            f = quads(5, 16)
            nf = np.cross(p[f[0, 1]] - p[f[0, 0]], p[f[0, 2]] - p[f[0, 0]])
            put(f"{name}{sd}", p, f if (nf[2] < 0) == (sd > 0) else f[:, ::-1], grid_uv(5, 16), chart_, hold(p))

    chart("tie", 120, 300, lambda q: trim(mixed(mixed(HIGH, FOLDED, 0.05), mixed(HIGH, FOLDED, 0.45), pen([(0.5, 0.0), (0.42, 0.3), (0.3, 0.75)], q.uv[:, 0], q.uv[:, 1], 0.05, 0.02)), (np.minimum(np.minimum(q.uv[:, 0], 1 - q.uv[:, 0]) * 14, (1 - q.uv[:, 1]) * 40)) - 1.2, 1.1))
    ribbon("tie1", [(36, 372, 557), (31, 386, 554), (27, 404, 554), (25, 424, 555)], (3, 6, 7.5, 7), "tie")
    ribbon("tie2", [(40, 372, 557), (46, 385, 554.5), (49, 400, 555), (53, 414, 557)], (3, 5.5, 6.5, 6), "tie")

    # Flowers: five round petals that lie open, a heart of gold.
    chart("petal", 160, 160, lambda q: petal_paint(q, PETAL, np.array([246.0, 196, 190])))
    chart("petal2", 160, 160, lambda q: petal_paint(q, np.array([247.0, 176, 188]), np.array([224.0, 104, 134])))
    chart("heart", 48, 48, lambda q: mixed(HEART, HEART * 0.72, smooth(q.uv[:, 1], 0.4, 0.9)))

    def petal_paint(q, light, deep):
        y, x = q.uv[:, 1], q.uv[:, 0] - 0.5
        c = mixed(light, deep, smooth(y, 0.55, 0.0) * 0.75)
        c = mixed(c, deep, 0.5 * pen([(0.0, 0.05), (0.01, 0.4), (0.0, 0.75)], x, y, 0.018, 0.012))
        for sd in (-1, 1):
            c = mixed(c, deep, 0.35 * pen([(0.05 * sd, 0.08), (0.14 * sd, 0.35), (0.22 * sd, 0.62)], x, y, 0.014, 0.012))
        return c

    def flower(name, at_, way, size, chart_, w):
        at_, n = XYZ(*at_), unit(np.array(way, float))
        s1 = unit(np.cross(n, P(0, 1, 0)))
        s2 = np.cross(n, s1)
        y, x = np.meshgrid(np.linspace(0, 1, 6), np.linspace(-1, 1, 7), indexing="ij")
        for j in range(5):
            an = j / 5 * math.tau + 0.3
            d, e = s1 * math.cos(an) + s2 * math.sin(an), -s1 * math.sin(an) + s2 * math.cos(an)
            wide = 0.50 * np.sin(np.clip(y * 0.86 + 0.1, 0, 1) * math.pi) ** 0.75
            up = 0.10 + 0.30 * y - 0.34 * y**2 + 0.10 * x**2 + 0.05 * np.sin(j * 2.1) * y
            v = at_ + size * S * ((y * (1 - 0.10 * x**2))[..., None] * d + (x * wide)[..., None] * e + (up + 0.02 * (j % 2))[..., None] * n).reshape(6, 7, 3)
            p, f = v.reshape(-1, 3), quads(7, 6)
            if np.cross(p[f[0, 1]] - p[f[0, 0]], p[f[0, 2]] - p[f[0, 0]]) @ n < 0:
                f = f[:, ::-1]
            u_ = grid_uv(7, 6)
            put(f"{name}{j}", p, f, u_, chart_, w(p))
            put(f"{name}{j}b", p - n * 0.0006, f[:, ::-1], u_, chart_, w(p))
        a, b_ = np.meshgrid(np.linspace(0, math.tau, 11), np.linspace(0.02, 1.5, 5))
        v = at_ + size * S * 0.17 * (np.sin(b_)[..., None] * (np.cos(a)[..., None] * s1 + np.sin(a)[..., None] * s2) + (np.cos(b_) + 0.8)[..., None] * n)
        p = v.reshape(-1, 3)
        put(name + "h", p, outward(p, quads(11, 5), at_), grid_uv(11, 5), "heart", w(p), "gold")

    on = lambda name: lambda p: Weights(rig, len(p)).add(name, 1.0).done()
    flower("hipflower", knot, (-0.45, 0.1, -0.9), 15, "petal", hold)
    flower("hairflower", (55.5, 70, 606), (-0.93, 0.18, -0.34), 13.5, "petal", on("Bip_C_Head"))
    flower("hairflower2", (56.5, 86, 616), (-0.98, -0.02, -0.12), 8.5, "petal2", on("Bip_C_Head"))

    # Gold: one band round her left arm, one round each wrist, one round the right ankle.
    chart("gold", 256, 48, lambda q: mixed(mixed(TRIM, np.array([255.0, 246, 220]), smooth(np.sin(q.uv[:, 0] * 19), 0.5, 0.8) * 0.8), TRIM * 0.7, smooth(q.uv[:, 1], 0.55, 0.9) * 0.6))

    def hoop(name, at_, along_, ra, rb, wide, w):
        d = unit(along_)
        s1 = unit(np.cross(d, P(0, 0, 1)))
        s2 = np.cross(d, s1)
        a, b_ = np.meshgrid(np.linspace(0, math.tau, 21), np.linspace(0, math.tau, 6))
        c = np.cos(a)[..., None] * s1 * ra + np.sin(a)[..., None] * s2 * rb
        o = unit(c)
        v = at_ + (c + o * (1.3 * np.cos(b_))[..., None] + d * (wide * np.sin(b_))[..., None]) * S
        p = v.reshape(-1, 3)
        f = quads(21, 6)
        put(name, p, outward(p, f, np.repeat((at_ + c * S)[:1], 6, 0).reshape(-1, 3)[f].mean(1)), grid_uv(21, 6), "gold", w(p), "gold")

    j = rig.POSED
    mix = lambda a, b, k: j[a] + (j[b] - j[a]) * k

    def girth(at_, d, pick):
        """The limb's own middle and half breadths where a hoop goes round it."""
        d = unit(d)
        m = pick & (np.abs((bv - at_) @ d) < 0.012)
        s1 = unit(np.cross(d, P(0, 0, 1)))
        s2 = np.cross(d, s1)
        x, y = (bv[m] - at_) @ s1, (bv[m] - at_) @ s2
        return at_ + s1 * (x.min() + x.max()) / 2 + s2 * (y.min() + y.max()) / 2, np.ptp(x) / 2 / S + 0.9, np.ptp(y) / 2 / S + 0.9

    t = b["along"]
    for name, a, c, k, wide, pick, bone in (
        ("armband", "Bip_L_UpperArm", "Bip_L_LowerArm", 0.55, 3.0, (t > 0.3) & (t < 0.8) & (bv[:, 0] < 0), "Bip_L_UpperArm"),
        ("wristL", "Bip_L_LowerArm", "Bip_L_Hand", 0.9, 1.7, (t > 1.6) & (bv[:, 0] < 0), "Bip_L_LowerArm"),
        ("wristR", "Bip_R_LowerArm", "Bip_R_Hand", 0.9, 1.7, (t > 1.6) & (bv[:, 0] > 0), "Bip_R_LowerArm"),
        ("anklet", "Bip_R_LowerLeg", "Bip_R_Foot", 0.93, 1.5, (r > 800) & (bv[:, 0] > 0), "Bip_R_LowerLeg")):
        p0, d = mix(a, c, k), j[c] - j[a]
        c0, ra, rb = girth(p0, d, pick)
        hoop(name, c0, d, ra, rb, wide, on(bone))


if __name__ == "__main__":
    bv, bw, arm, bodied = body()
    if not SEA:
        chart("body", *([1900] * 2 if OUTFIT and OUTFIT != "base" else [2420] * 2), wardrobe.underlayer(sys.modules[__name__]) if OUTFIT == "base" else suit)
    face()
    hair(bv, bw, arm, next(p for p in model.parts if p["name"] == "face")["v"])
    ears()
    if WEAR:
        import outfits

        outfits.wear(WEAR, sys.modules[__name__], bv, bw, arm, bodied)
    elif BASE:
        underwear(bv, bw, arm, bodied)
        hand.clothes("seraphine", sys.modules[__name__], bv, bw)
    elif SEA:
        seaside(bv, bw, arm, bodied)
    elif OUTFIT != "base":
        girdle(bv, bw, arm)
    if OUTFIT:
        wardrobe.dress(OUTFIT, sys.modules[__name__], bv, bw, arm, bodied)
    if not SEA and "BARE" not in os.environ and (not OUTFIT or wardrobe.LOOK[OUTFIT]["hem"]):  # BARE: to compare with sheet 02
        coat(bv, bw, arm)
    if not SEA:
        boots()
    if BASE and not WEAR:  # her left foot, straight ahead and about its ankle: Elian's base body has none and takes this one, larger
        mine = [q for q in model.parts if q["name"] == "feet" or q["name"].startswith(("toe", "nail")) and not q["name"].endswith("-1")]
        out_ = {}
        for i, q in enumerate(mine):
            f_ = q["f"][(q["v"][q["f"]][..., 0] < 0).all(1)]
            u_, j_ = np.unique(f_, return_inverse=True)
            out_ |= {f"f{i}": j_.reshape(-1, 3).astype(np.int32), f"v{i}": (q["v"][u_] - rig.POSED["Bip_L_Foot"]).astype(np.float32), f"n{i}": q["n"][u_].astype(np.float32), f"uv{i}": np.asarray(q["uv"])[u_].astype(np.float32),
                     f"px{i}": np.stack([off(q["v"][u_]), row(q["v"][u_]), zed(q["v"][u_])], 1).astype(np.float32)}
        np.savez_compressed(os.path.join(os.path.dirname(os.path.abspath(__file__)), "foot.npz"), charts=[q["chart"] for q in mine], toe=rig.POSED["Bip_L_ToeBase"] - rig.POSED["Bip_L_Foot"], **out_)
    down = lambda a, b, k: [(rig.TPOSE[b] - rig.TPOSE[a]) * t for t in np.linspace(0, 1, k)]
    colliders = [("Bip_C_UpperChest", [P(0, 0.05, 0.01), P(0, -0.03, 0.01)], 0.09), ("Bip_C_Hips", [P(-0.04, -0.01, 0.0), P(0.04, -0.01, 0.0)], 0.108)]
    for s in "LR":
        colliders += [(f"Bip_{s}_UpperLeg", down(f"Bip_{s}_UpperLeg", f"Bip_{s}_LowerLeg", 5), 0.086 if WEAR and not SHORT else 0.073), (f"Bip_{s}_LowerLeg", down(f"Bip_{s}_LowerLeg", f"Bip_{s}_Foot", 5), 0.072 if WEAR else 0.054)]
    if SEA and not BASE and DYE != "ivory":  # another colour of the same clothes: only the picture differs
        Image.fromarray(model.recolour()).save(f"{OUT}.{DYE}.png")
        sys.exit()
    if WEAR:
        colliders += outfits.colliders(sys.modules[__name__], colliders, False)
    if BASE and not HEELS:  # her hair takes any colour
        dyed = lambda c: np.asarray(c, float) * UNDER / IVORY
        model.keys = (("hair", "under"), [(0, LINE), (0.25, STRAND), (0.5, IVORY_LOW), (0.7, IVORY), (0.85, IVORY_LIT), (1, np.array([255.0, 254, 251]))],
            [(0, dyed(LINE)), (0.25, dyed(STRAND)), (0.5, UNDER_LOW), (0.7, UNDER), (0.85, dyed(IVORY_LIT))])
    key_ = "Keyed_" if BASE and not HEELS else ""
    sheet = model.write(OUT, "Seraphine",
        dict(face=dict(name="Ser_Painted_Face_SKIN", shade=SHADE["skin"], outline=True), eye=dict(name="Ser_Painted_Eye_FACE"), lash=dict(name=f"Ser_Painted_{key_}Lash_FACE", blend="blend"), cloth=dict(name="Ser_Painted_CLOTH", shade=SHADE["cloth"], outline=True), **(dict(pale=dict(name="Ser_Painted_Pale_CLOTH", shade=(0.88, 0.82, 0.86), outline=True)) if SEA else {}), gold=dict(name="Ser_Painted_Gold_CLOTH", shade=(0.86, 0.76, 0.68), outline=True), skin=dict(name="Ser_Painted_Skin_SKIN", shade=SHADE["skin"], outline=True), **(dict(plain=dict(name="Ser_Painted_Plain_SKIN", shade=SHADE["skin"])) if DOLL else {}), hair=dict(name=f"Ser_Painted_{key_}HAIR", shade=SHADE["hair"], outline=True), under=dict(name=f"Ser_Painted_{key_}Under_HAIR", shade=(0.86, 0.84, 0.92)), liner=dict(name="Ser_Painted_Liner_CLOTH", shade=(0.86, 0.84, 0.92)), **(dict(nail=dict(name="Ser_Painted_Nail_Liner_CLOTH", shade=(0.86, 0.84, 0.92))) if BASE else {}), **(outfits.materials("Ser") if WEAR else {})),
        # stiffness, gravity, drag, radius, what it lies on
        dict(LongHair=(1.0, 0.04, 0.35, 0.02, [0, 1]), FrontHair=(1.2, 0.03, 0.35, 0.01, [0]), **(outfits.springs(rig) if WEAR else {}), **(dict(Sleeve=(0.7, 0.4, 0.4, 0.012, [1, 2, 3])) if OUTFIT == "ritual" else {}), Coat=(1.8, 0.1, 0.4, 0.003, [2, 3, 4, 5]) if SHORT else (1.2, 0.2, 0.38, 0.03, [2, 3, 4, 5]) if WEAR else (0.8, 0.45, 0.4, 0.012, [2, 3, 4, 5]) if SEA or OUTFIT == "town" else (1.6, 0.03, 0.35, 0.012, [1, 2, 3, 4, 5])), colliders)
    if len(sys.argv) > 3:
        Image.fromarray(sheet[..., :3]).resize((2048, 2048)).save(sys.argv[3])
