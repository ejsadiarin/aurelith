"""Darius Dragonheart, king of Caldrath (#276): one of the ten Black Knights, called the White Knight. Second model: about 37 to look at,
white hair slicked back, a scar over his left eye, black steel edged with gold, a white cape, the golden crown of wings, the gloves of his house.

    python3 assets-src/characters/king.py .cache/king.vrm            # about 15 s; --bare leaves armour and cape out, to judge the figure

He stands on Elian's builder (elian.py, `--base`): the same base body, face, expressions, bones and tables, so that everything the game does with
a hero works on him. What makes him another man is in PATCH and in the tables under it; what he wears is in this file.
Every number counts in px of Elian's sheet, as there: `row` down from the crown, `off` from the middle (+ his left), `z` from front to back.
"""
import json
import math
import os
import sys
import types

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
BARE = "--bare" in sys.argv
if BARE:
    sys.argv.remove("--bare")
OUT = sys.argv[1]

# ---------------------------------------------------------------- the man
# Elian's builder keeps these inside its functions or needs them before its first line is done. Each must be found exactly once.
PATCH = [
    ("(996.0, 1.9375, 610.0) if BASE", "(996.0, 2.03, 610.0) if BASE"),  # 1.99 m without boots
    ("SMALL = 0.94", "SMALL = 0.915"),  # an older, bigger man: the head smaller against the shoulders
    ("ELBOW, WRIST = (125, 350, 652), (159.5, 476, 636)", "ELBOW, WRIST = (134, 351, 652), (168, 477, 636)"),
    ("UpperArm=(90, 217, 638)", "UpperArm=(97, 216, 638)"),
    ("RGB(0x0B0E1C, 0x2B3A8C, 0x3F6FC2, 0x62AEE6, 0xB4E4FA)", "RGB(0x24160F, 0x7E5426, 0xB5843C, 0xDDB769, 0xF9EBBE)"),  # pale gold eyes
    ("np.repeat(RGB(0x15141B)[0][None], len(x), 0)", "mixed(mixed(np.repeat(RGB(0xB3AEB6)[0][None], len(x), 0), RGB(0x7F7986)[0], smooth(y - (t_ + l_) / 2, 0.2, 0.7)), RGB(0xD8D5DA)[0], 0 * x)"),
    ("top, low = np.array([(-11, -8.6), (-5.5, -10.4), (2.5, -12.6), (8.5, -13.1), (17, -9.6)]), np.array([(-11, -6.6), (-5.5, -8.0), (2.5, -10.0), (8.5, -11.2), (17, -9.4)])",
     "top, low = np.array([(-11.6, -11.2), (-5.5, -12.2), (2.5, -13.4), (9.5, -13.3), (17.4, -8.8)]), np.array([(-11.6, -8.0), (-5.5, -8.9), (2.5, -10.2), (9, -10.8), (17.4, -8.6)])"),
    ("4.5 * np.abs(2 * (ang / 7.3 % 1) - 1) ** 1.4 * smooth(ang, 66, 50) - 1.5", "1.6 * np.abs(2 * (ang / 5.1 % 1) - 1) ** 1.4 * smooth(ang, 66, 50) - 1.0"),
    ("[0, 10, 20, 30, 40, 50, 60, 80, 100, 112, 124, 180], [66, 63.5, 64, 70, 80, 89, 95, 101, 106, 114, 128, 141]", "[0, 11, 22, 33, 42, 50, 57, 64, 74, 100, 112, 124, 180], [65, 63.5, 62, 62, 66, 72.5, 80, 89, 99, 104, 113, 126, 138]"),  # his open brow
    ("* (1 - smooth(x, 15.4, 16.8))", "* (1 - smooth(x, 15.4, 16.8)) * (1 - (q.sg > 0) * (1 - smooth(np.abs(x + 0.6 - 0.24 * (y + 10)), 0.8, 1.15)))"),  # the scar parts his left brow
    ("0.0015, brow, 16)", "0.0015, brow, 16, solo=True)"),
    ("lashes += [flick(", "lashes += [] and [flick("),  # plain lashes
    ("keep=170, nv=17", "keep=260, nv=25"),
    ("w = wide * np.where(t < peak, 0.14 + 0.86 *", "w = wide * np.where(t < peak, 0.4 + 0.6 *"),  # his locks leave the hairline broad
]


def builder():
    path = os.path.join(HERE, "elian.py")
    src = open(path).read()
    for was, to in PATCH:
        assert src.count(was) == 1, ("elian.py has changed: look at PATCH", was, src.count(was))
        src = src.replace(was, to)
    m = types.ModuleType("elian")
    m.__file__ = path
    sys.modules["elian"] = m
    sys.argv = [path, "-", OUT, "--base", "--wear", "fighter", "--hair", "back"]
    exec(compile(src, path, "exec"), m.__dict__)
    return m


h = builder()
import outfits
import wardrobe
from kit import P, RGB, Weights, calm, curve, cut_along, cut_folds, ease, grid_uv, inside, line, mixed, near, normals, outward, pen, quads, smooth, swell, tress, unit

XYZ, S, rig, put, chart = h.XYZ, h.S, h.rig, h.put, h.chart
row, off, zed = h.row, h.off, h.zed

# Broader over chest and shoulders than Elian, no narrow waist.
broad = lambda r: float(np.interp(r, [170, 190, 208, 260, 330, 380, 440, 480], [1, 1.05, 1.085, 1.075, 1.04, 1.02, 1.0, 1]))
h.TRUNK = [[r, w * broad(r), f - 2.5 * float(np.interp(r, [190, 240, 300, 400], [0, 1, 0.6, 0])), b + 2 * float(np.interp(r, [190, 240, 320], [0, 1, 0]))] for r, w, f, b in h.TRUNK]
h.TRUNK_OWN = [[r, w * broad(r), f, b] for r, w, f, b in h.TRUNK_OWN]
# A square jaw, a broad chin.
h.FACEW = [[r, w + float(np.interp(r, [108, 124, 136, 146, 155, 162, 166.4], [0, 0.3, 0.8, 1.2, 1.1, 0.8, 0]))] for r, w in h.FACEW]
h.EYE = (20.6, 110.8)

h.SKIN, h.SKIN_LOW, h.NECK, h.ROSE = RGB(0xF8E2D1, 0xDDB2A0, 0xCE9C8C, 0xC79184)
h.HAIR, h.HAIR_LIT, h.HAIR_LOW, h.GLOSS, h.STRAND, h.UNDER = RGB(0xE9E9F0, 0xFCFCFD, 0xA6A7BD, 0xFFFFFF, 0x55566C, 0x8C8DA4)

# ---------------------------------------------------------------- his colours

PLATE, PLATE_LIT, PLATE_LOW, SHEEN, WORN, WARM = RGB(0x34353F, 0x5A5D6C, 0x1B1B23, 0x8A90A4, 0xAEB1BE, 0x46343A)
GOLD, GOLD_LIT, GOLD_LOW, GOLD_DEEP = RGB(0xDDAE55, 0xFFE9A8, 0xA8702C, 0x6A411B)
WHITE, WHITE_LIT, WHITE_LOW, WHITE_DEEP = RGB(0xEFECEC, 0xFFFFFF, 0xC6C3D2, 0x9C99B0)
CLOTH, CLOTH_LIT, CLOTH_LOW = RGB(0x24232B, 0x393843, 0x15141B)
CRIM, CRIM_LIT, CRIM_LOW, CRIM_DEEP = RGB(0x86192C, 0xA52C3D, 0x5C0F20, 0x3A0915)
INK = h.INK

# ---------------------------------------------------------------- hair: combed back, close to the skull

h.LOCKS.clear()
at_ = h.at_
# As the owner's pictures draw it: an open brow with high corners, close at the sides, low on top; uneven clumps that lie over each other and
# come loose at their tips; a few long hairs that fall over the face.
_arch = lambda r_: max(1 - max((88 - r_) / 61.0, 0) ** 2.3, 0) ** (1 / 2.3)
h.SHELL = [[r_, max(48.6 * _arch(r_), 0.4), 600 - 51 * _arch(r_), 600 + 58 * _arch(r_)] for r_ in (27, 27.3, 28, 29.4, 31.5, 34.5, 38.5, 44, 51, 60, 70, 80, 88)]
h.SHELL += [[98, 48.2, 549, 657], [108, 47, 549, 654], [118, 45, 549, 649.6], [128, 40.5, 552, 645], [138, 34.6, 560, 641], [148, 30, 572, 638], [158, 27, 583, 636], [168, 25, 590, 635]]
h.up_ = lambda r: r - 1.0 * (1 - smooth(r, 26, 74))
MID = np.array([0.0, 88, 600])
_skin = np.concatenate([h.scalp(np.arange(-180, 180, 4.0), np.full(90, r_)) for r_ in np.arange(27, 160, 2.0)]) - MID
_far = np.linalg.norm(_skin, axis=1)


def combs(name, wide, a, b, lifts, sway=0.0, tip=(0, 0, 0), peak=0.4):
    """A lock from `a` over the skull to `b` (off, row, z). `lifts`: px it stands off the hair at (share of its way, px); `sway`: px it bends aside; `tip`: where its point leaves to."""
    a_, b_ = np.array(a, float) - MID, np.array(b, float) - MID
    la, lb = np.linalg.norm(a_), np.linalg.norm(b_)
    w = math.acos(np.clip(a_ @ b_ / la / lb, -1, 1))
    side = np.cross(a_, b_)
    side /= np.linalg.norm(side)
    way = []
    for t in np.linspace(0, 1, 9):
        d = (math.sin((1 - t) * w) * a_ / la + math.sin(t * w) * b_ / lb) / math.sin(w) + side * sway / 60 * math.sin(math.pi * t)
        d /= np.linalg.norm(d)
        on = _far[np.argmax(_skin @ d / _far)] + float(np.interp(t, *zip(*lifts)))
        k = float(smooth(t, 0, 0.16))
        way.append(tuple(MID + d * (la * (1 - k) + on * k) + np.array(tip, float) * max(0, (t - 0.72) / 0.28) ** 1.6))
    at_(name, wide, *way, peak=peak)


LINE = [(0, 65, 554), (9, 63.5, 554.5), (18, 62, 556.5), (26, 62, 560.5), (32.5, 65, 566), (37, 71.5, 571.5), (40.5, 79, 576.5), (43.5, 88, 582)]  # from the middle of the brow to before the ear
_rnd = np.random.default_rng(11)
# What lies under: covers the skull, close.
for k_, (o_, r_, z_) in enumerate(LINE):
    for sg, s_ in ((1, "L"), (-1, "R")) if k_ else ((1, "L"),):
        to = [(4, 74, 657), (10, 74, 657), (18, 76, 655), (26, 80, 651), (32, 88, 646), (34, 98, 643), (35, 107, 640), (36, 116, 636)][k_]
        combs(f"up{k_}{s_}", 9.5 if k_ < 5 else 8.0, (sg * o_, r_, z_), (sg * to[0], to[1] + _rnd.uniform(-4, 4), to[2]), [(0, 0), (0.2, 1.6), (0.6, 1.0), (1, 0.6)], sway=_rnd.uniform(-2, 2))
# What one sees: broad and narrow by turns, all of it leaning to his left, each ending where the others do not.
for name, wide, a, b, lifts, sway, tip in (
        ("sw0", 12.0, (-21, 62, 557.5), (-20, 62, 655), [(0, 0.6), (0.2, 5.0), (0.6, 4.2), (1, 3.0)], 5, (-3, 2, 5)),
        ("sw1", 8.0, (-10, 63.5, 554), (4, 48, 647), [(0, 0.6), (0.2, 7.0), (0.6, 5.6), (1, 4.0)], 5, (4, -2, 6)),
        ("sw2", 13.5, (1, 65, 553.5), (18, 66, 655), [(0, 0.8), (0.2, 6.2), (0.6, 5.0), (1, 2.6)], 3, (3, 4, 5)),
        ("sw3", 7.0, (10, 63.5, 554), (34, 58, 636), [(0, 0.6), (0.2, 7.4), (0.6, 5.8), (1, 4.4)], 2, (5, -1, 5)),
        ("sw4", 11.5, (20, 62, 557), (34, 76, 645), [(0, 0.6), (0.2, 5.0), (0.6, 4.2), (1, 2.6)], 1, (4, 4, 4)),
        ("sw5", 9.0, (-29, 63, 562.5), (-37, 70, 640), [(0, 0.6), (0.2, 4.0), (0.6, 3.6), (1, 3.0)], 3, (-5, 0, 5)),
        ("sw6", 8.0, (29, 62.5, 562.5), (43, 78, 630), [(0, 0.6), (0.2, 4.0), (0.6, 3.6), (1, 3.0)], -2, (5, 2, 5)),
        ("tmaL", 8.5, (35, 68, 569), (43, 95, 632), [(0, 0.6), (0.2, 3.4), (0.6, 3.8), (1, 3.0)], -3, (4, 3, 5)),
        ("tmaR", 8.5, (-35, 68, 569), (-43, 92, 633), [(0, 0.6), (0.2, 3.4), (0.6, 3.8), (1, 3.0)], 3, (-4, 1, 6)),
        ("tmbL", 7.0, (39.5, 77, 575), (44, 101, 628), [(0, 0.2), (0.2, 0.9), (0.6, 1.0), (1, 1.2)], -4, (3, 5, 4)),
        ("tmbR", 7.0, (-39.5, 77, 575), (-44, 100, 629), [(0, 0.2), (0.2, 0.9), (0.6, 1.0), (1, 1.2)], 4, (-3, 4, 5))):
    combs(name, wide, a, b, lifts, sway, tip, peak=0.45)
# The back of the head: short, laid on the skull, roots tucked under what is swept back; broad and narrow by turns, down to a clean nape.
for name, wide, a0, a1, r0, r1, off__ in (("b0", 11, 146, 151, 88, 137, 0.6), ("b1", 12, 164, 166, 86, 144, 0.6), ("b2", 12, 182, 180, 86, 147, 0.6), ("b3", 12, 200, 197, 86, 143, 0.6), ("b4", 11, 216, 211, 88, 138, 0.6),
                                          ("t0", 9, 140, 154, 54, 116, 2.4), ("t1", 13, 156, 171, 44, 127, 2.8), ("t2", 8.5, 174, 183, 42, 118, 3.4), ("t3", 14, 190, 197, 44, 130, 2.6), ("t4", 9, 212, 210, 52, 119, 2.8)):
    way = lambda k: (a0 + (a1 - a0) * k, r0 + (r1 - r0) * k)
    h.LOCKS["nape" + name] = (wide, 0.5, "round", [(*way(0), -3.0), (*way(0.2), off__ * 0.4), (*way(0.45), off__), (*way(0.75), off__ + 0.6), (*way(1), off__ + 2.6)])
for sg, k_ in ((1, "L"), (-1, "R")):  # behind the ear
    at_("behinda" + k_, 9, (sg * 47, 84, 618), (sg * 47.5, 97, 627), (sg * 45, 112, 634), (sg * 40, 127, 639), (sg * 37, 137, 642), peak=0.5)
    at_("behindb" + k_, 9, (sg * 44, 78, 632), (sg * 45, 94, 638), (sg * 42, 111, 643), (sg * 37, 127, 645), (sg * 34, 140, 648), peak=0.5)
    at_("burn" + k_, 4.6, (sg * 42.6, 82, 579), (sg * 45.6, 91, 585), (sg * 46.4, 101, 588.5), (sg * 45.4, 111, 589), peak=0.4)
# Loose: one long hair over the brow and past the nose, a short one beside it, one down each temple, two that stand off the top. They leave the
# hairline low enough to come out from under the crown.
at_("f_a", 2.0, (5, 62, 555), (3.5, 63, 550.5), (-1, 70, 547.5), (-6.5, 81, 546), (-10, 95, 545.5), (-9.5, 110, 543.5), (-5, 125, 540.5), peak=0.3)
at_("f_b", 1.5, (8, 62, 555), (10, 64, 551), (13, 71, 548.5), (13.5, 81, 547), (10.5, 92, 547.5), peak=0.3)
at_("f_c", 1.7, (-29, 61, 563), (-36, 62, 561), (-42, 68, 561), (-45, 82, 564), (-44.5, 97, 567), (-41, 111, 569), peak=0.3)
at_("f_d", 1.4, (32, 63, 566), (40, 65, 566), (45, 73, 568), (46.5, 87, 572), (45, 99, 575), peak=0.3)
at_("w_a", 1.5, (-8, 40, 556), (-12, 31, 558), (-13, 23, 567), (-8, 18.5, 581), (2, 19, 598), peak=0.3)
at_("w_b", 1.6, (14, 34, 566), (22, 26, 582), (32, 25.5, 604), (41, 34, 627), (45, 47, 645), peak=0.3)
h.FRINGE = [h.outline(k)[0] for k in ("f_a", "f_b")] + [[(-60, 30), (60, 30), (50, 88), (42, 79), (38, 68), (33, 65), (26, 62), (18, 62), (0, 65), (-18, 62), (-26, 62), (-33, 65), (-38, 68), (-42, 79), (-50, 88)]]
h.SIDES = [h.outline("tmbL")[1]]


def combed():
    """White hair in two tones: the light half of each clump, one shaded half with a clean border, shade in tongues at the roots, few lines."""
    for name, q in h.model.charts.items():
        if not name.startswith("lock_"):
            continue
        key = name[5:]
        fine = key[:2] in ("f_", "w_")
        seed = sum((i + 3) * ord(ch) for i, ch in enumerate(key))
        rnd = np.random.default_rng(seed)
        phase, bite, much, deep = rnd.uniform(0, 6.3), rnd.uniform(0.04, 0.10), rnd.uniform(0.24, 0.42), rnd.uniform(0.06, 0.14)
        seams = [(rnd.uniform(0.2, 0.8), rnd.uniform(0.0, 0.35), rnd.uniform(0.25, 0.5)) for _ in range(0 if key.startswith('nape') else 1 + (seed % 2))]
        flip, under_ = key.endswith("R") or key in ("sw0", "sw5"), key.startswith(("up", "nape", "behind", "burn"))

        def paint(p, key=key, phase=phase, bite=bite, much=much, deep=deep, seams=seams, flip=flip, under_=under_, fine=fine):
            u, t = p.uv[:, 0], p.uv[:, 1]
            u = 1 - u if flip else u
            low, back = mixed(h.HAIR_LOW, h.HAIR, 0.12), smooth(zed(p.p), 610, 640)
            c = np.repeat((h.HAIR if fine else h.HAIR_LIT)[None], len(u), 0)
            if fine:
                return mixed(c, h.HAIR_LOW, 0.5 * smooth(u, 0.5, 0.6))
            wave = 0.05 * np.sin(t * 9 + phase) + 0.03 * np.sin(t * 21 + phase * 2)
            shade = smooth(u, 1 - much + wave - 0.02, 1 - much + wave + 0.02)
            c = mixed(c, h.HAIR, 0.9 * smooth(u, 0.98 - much * 1.7 + wave, 1.0 - much * 1.7 + wave))
            c = mixed(c, low, 0.95 * shade)
            # Roots: tongues of shade that run up into the light.
            tongue = -1.0 if key.startswith(('nape', 'behind')) else deep + bite * np.abs(np.sin(u * 9 + phase)) ** 0.7 + bite * 0.6 * np.sin(u * 23 + phase)
            c = mixed(c, low, 0.95 * (1 - smooth(t - tongue, -0.012, 0.012)))
            c = mixed(c, h.UNDER, 0.8 * (1 - smooth(t - 0.4 * tongue, -0.012, 0.012)))
            c = mixed(c, low, (0.55 if under_ else 0.0) * np.ones(len(u)))
            c = mixed(c, low, 0.45 * back * smooth(row(p.p), 92, 132))
            for at__, a, long_ in seams:
                k = np.clip((t - a) / long_, 0, 1)
                w_ = 0.022 * np.clip(4 * k * (1 - k), 0, 1) ** 0.6
                c = mixed(c, h.STRAND, 0.8 * (np.abs(u - at__ - 0.05 * np.sin(t * 5 + phase)) < w_))
            return mixed(c, h.STRAND, 0.9 * smooth(np.abs(2 * p.uv[:, 0] - 1), 0.93, 0.97) * smooth(t, 0.08, 0.2))

        q["paint"] = paint


# ---------------------------------------------------------------- his jaw

# row, half width as seen from ahead: down from the cheekbone, a corner, a straight line to a square chin
JAWLINE = [[118, 39.6], [126, 38.2], [134, 36.2], [140, 33.9], [146, 30.6], [151, 26.4], [155, 22.4], [159, 17.6], [162, 13.2], [164.5, 8.4], [166.2, 4]]


def jaw():
    """The builder warps by rows of four pixels, and the edge wavers. Here it is measured again, finely, along every edge of the skin, and laid on JAWLINE."""
    h.model.parts[:] = [p for p in h.model.parts if not p["name"].startswith("jawink")]  # broken into ticks beside white hair it read as wrinkles
    face = next(p for p in h.model.parts if p["name"] == "face")
    f = face["f"]
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    s = np.linspace(0, 1, 9)[:, None, None]
    for _ in range(4):
        v = face["v"]
        q = (v[e[:, 0]] * (1 - s) + v[e[:, 1]] * s).reshape(-1, 3)
        q = q[zed(q) < 606]
        rows, to = np.arange(118, 166.3, 0.8), np.array(JAWLINE, float).T
        r, a = row(q), np.abs(off(q))
        now = np.array([a[np.abs(r - k) < 0.45].max() for k in rows])
        k = np.clip(curve(JAWLINE, rows)[:, 0] / now, 0.8, 1.25)
        for p in h.model.parts:  # the ink along its edge and the skin that closes the head behind it go with it
            if p["name"].startswith(("face", "jaw", "lobe", "gap")):
                v = p["v"]
                m = 1 + (np.interp(row(v), rows, k) - 1) * smooth(row(v), 118, 126) * (1 - smooth(row(v), 164.8, 166.2)) * (1 - smooth(zed(v), 604, 612))
                p["v"] = v * np.stack([m, np.ones_like(m), np.ones_like(m)], 1)
    # Where the skin folds under the jaw its outline would shine through the cheek as flecks: those places lie a little deeper.
    n = face["n"]
    under_ = (1 - smooth((normals(face["v"], f) * n).sum(1), 0.15, 0.75)) * smooth(row(face["v"]), 136, 144)
    face["v"] = face["v"] - n * (under_ * 1.5 * S)[:, None]
    # What was moved point by point wavers: the corner and the edge that runs up to the ear are drawn smooth again.
    v = face["v"]
    corner = smooth(row(v), 126, 136) * (1 - smooth(row(v), 158, 163)) * smooth(np.abs(off(v)), 20, 27) * smooth(zed(v), 560, 575)
    face["v"] = ease(v, f, corner, 10)
    print("jaw, how far it still is off:", float(np.abs(now - curve(JAWLINE, rows)[:, 0]).max().round(2)), "px")


def moods():
    """Two faces are his alone. At ease (`relaxed`) a grin to one side, a brow up; in earnest (`angry`) nothing moves but the brows and the lids: a shut mouth
    is colder than bared teeth. Put together, region by region, from the shapes the base body has: 1 fun, 3 anger, 4 joy, 5 surprise, 11 lids shut."""
    for p in h.model.parts:
        m = p.get("morph")
        if m is None:
            continue
        o, r, name = off(p["v"]), row(p["v"]), p["name"]
        brow = np.ones(len(r)) if name.startswith("brow") else np.zeros(len(r)) if name != "face" else 1 - smooth(r, 99, 104)
        mouth = smooth(r, 124, 132)
        eyes = np.clip(1 - brow - mouth, 0, 1)
        left = smooth(o, -14, 14)
        mix = lambda *q: sum(m[i] * (k * np.ones(len(r)))[:, None] for i, k in q)
        easy = mix((1, mouth * (0.5 + 1.9 * smooth(o, -16, 16))), (4, mouth * 0.28 * smooth(o, -8, 18)), (5, brow * (1 - left) * 1.1), (4, brow * left * 0.4), (1, eyes * 0.45))
        cold = mix((3, brow * 1.15), (3, eyes * 0.7), (11, eyes * 0.16))
        m = m.copy()
        m[1], m[3] = easy, cold
        p["morph"] = m


# ---------------------------------------------------------------- the years and the wound in his face

SCAR = [[(-4.2, -27.5), (-2.6, -21), (-0.6, -13.5), (0.2, -8)], [(1.0, 8.6), (2.4, 15), (4.6, 22), (5.2, 26.5)]]  # from the eye's middle: over the brow, on the cheek


def years():
    """The scar over his left eye. No folds and no lines beside it: with white hair every one of them adds ten years (owner)."""
    was = h.model.charts["face"]["paint"]

    def paint(q):
        c = was(q)
        o, r = off(q.p), row(q.p)
        # The scar: a drawn cut, healed pale, its lower side in shade.
        x, y = o - h.EYE[0], r - h.EYE[1]
        for way in SCAR:
            c = mixed(c, RGB(0xB5685C)[0], 0.95 * pen([(u + 0.35, v) for u, v in way], x, y, 1.25, 0.25))
            c = mixed(c, RGB(0xFBE3D8)[0], 0.95 * pen([(u - 0.25, v) for u, v in way], x, y, 0.62, 0.2))
        return mixed(c, RGB(0xB5685C)[0], 0.8 * pen([(0.6, 17.5), (3.2, 17.2), (6.0, 15.8)], x, y, 0.45, 0.2))

    h.model.charts["face"]["paint"] = paint


# ---------------------------------------------------------------- steel, ivory


def steel(q, edge=None, seed=0.0, k=1.0, rim=1.3):
    """Blackened plate. The game's painted materials mirror nothing, so what it mirrors is painted: a sky band above, a dark horizon under it,
    the warm ground below, two upright lights; and its edges are worn bright. `edge`: px from its outline."""
    up, turn_ = q.n[:, 1], np.arctan2(q.n[:, 0], -q.n[:, 2]) + 0.06 * math.sin(seed * 2.4)  # no two plates alike
    c = np.repeat(PLATE[None], len(up), 0)
    c = mixed(c, PLATE_LIT, 0.9 * smooth(up, 0.24, 0.29) * k)
    c = mixed(c, PLATE_LOW, 0.85 * smooth(up, 0.17, 0.13) * smooth(up, -0.02, 0.02) * k)
    c = mixed(c, PLATE_LOW, 0.8 * smooth(-up, 0.24, 0.30))
    c = mixed(c, WARM, 0.7 * smooth(-up, 0.55, 0.62))
    for at__, wide, tone in ((0.62, 0.10, SHEEN), (-0.95, 0.06, PLATE_LIT), (2.45, 0.09, PLATE_LIT), (-2.2, 0.07, SHEEN)):
        d = (turn_ - at__ - 0.35 * up + math.pi) % math.tau - math.pi
        c = mixed(c, tone, 0.85 * line(d, wide, 0.02) * smooth(up, -0.3, -0.1) * k)
        c = mixed(c, PLATE_LOW, 0.7 * line(d - wide * 1.9, wide * 0.5, 0.02) * smooth(up, -0.3, -0.1) * k)
    if edge is not None:
        c = mixed(c, PLATE_LOW, 0.8 * line(edge - rim * 2.7, 0.45))
        c = mixed(c, gilt(q), 1 - smooth(edge, rim + 0.35, rim + 0.85))
    return c


def gilt(q):
    """Gold as a painter does it: three flat tones by where it looks, and a hard white-gold light."""
    up, sd = q.n[:, 1], q.n[:, 0]
    c = np.repeat(GOLD[None], len(up), 0)
    c = mixed(c, GOLD_LOW, 0.95 * smooth(-up + 0.25 * sd, 0.16, 0.24))
    c = mixed(c, GOLD_DEEP, 0.8 * smooth(-up + 0.25 * sd, 0.62, 0.7))
    c = mixed(c, GOLD_LIT, 0.95 * smooth(up - 0.3 * sd, 0.34, 0.42))
    return mixed(c, GOLD_LIT, 0.9 * line(sd + 0.32 + 0.2 * up, 0.07, 0.02) * smooth(up, -0.3, -0.1))


CREST = [[np.array(r, float) for r in shape] for shape in json.load(open(os.path.join(HERE, "..", "blender", "world", "crest.json")))]


def crest(c, x, y, tall, tone=GOLD, low=GOLD_LOW):
    """The country's white dragon (blender/world/crest.json), `tall` px high about (0, 0); x to his left, y down."""
    d = np.full(len(x), -1e3)
    near_ = (np.abs(x) < tall * 0.75) & (np.abs(y) < tall * 0.75)
    for shape in CREST:
        g = inside(shape[0] * [tall, -tall], x[near_], y[near_])
        for hole in shape[1:]:
            g = np.minimum(g, -inside(hole * [tall, -tall], x[near_], y[near_]))
        d[near_] = np.maximum(d[near_], g)
    c = mixed(c, CLOTH_LOW, 0.8 * smooth(d, -1.0, -0.6))
    return mixed(c, mixed(tone, low, 0.55 * smooth(y / tall, 0.02, 0.3)), smooth(d, -0.25, 0.25))


chart_plain = lambda name, tone, size=48: chart(name, size, size, lambda q: np.repeat(tone[None], len(q.uv), 0))


def blade(name, pts, turned_from, w, nu=12, nv=20):
    """A long pointed plate, the finger of a wing. `pts`: (off, row, z, half breadth, half depth)."""
    v, f, uv, t = tress(XYZ, pts, turned_from, nu, nv)
    put(name, v, f, uv, "blade", w(v), "mantle", n=normals(v, f), extra=dict(t=t), keep=True)


def jewel(name, at__, wide, tall, w, deep=5.0, way=(0, 0, -1), mat="ivory"):
    """A white stone, cut, in a setting of gold. It looks along `way`."""
    c, n = XYZ(*at__), unit(np.array(way, float))
    s1 = unit(np.cross(P(0, 1, 0), n))
    s2 = np.cross(n, s1)
    on = lambda k, d: c + S * ((k * wide * np.sin(b))[:, None] * s1 + (k * tall * np.cos(b))[:, None] * s2 + d * n)
    b = np.linspace(0, math.tau, 9)
    v = np.concatenate([on(0.0, deep), on(0.5, deep), on(0.98, deep * 0.35)])
    f = outward(v, quads(9, 3), c)
    f = f[np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-12]
    chart("stone", 160, 64, lambda q: mixed(mixed(np.repeat(WHITE_LIT[None], len(q.uv), 0), RGB(0xC9DCF4)[0], 0.9 * ((np.floor(q.uv[:, 0] * 8) % 3 == 1) & (q.uv[:, 1] > 0.5))), RGB(0x9FB9E2)[0], 0.8 * ((np.floor(q.uv[:, 0] * 8) % 8 == 3) & (q.uv[:, 1] > 0.5))))
    put(name, v, f, grid_uv(9, 3), "stone", w(v), mat, n=np.repeat(n[None], len(v), 0), keep=True)
    b = np.linspace(0, math.tau, 25)
    v = np.concatenate([on(k, d) for k, d in ((0.94, 0.0), (1.02, deep * 0.55), (1.22, deep * 0.5), (1.3, -2.0))])
    f = outward(v, quads(25, 4), c - n * 0.02)
    chart("gilt", 96, 48, gilt)
    put(name + "set", v, f, grid_uv(25, 4), "gilt", w(v), mat, n=normals(v, f), keep=True)


# ---------------------------------------------------------------- what he wears


def unrolled(w, g):
    """The trunk laid flat round him, its seam down the spine under the cape: what is drawn on it stays sharp and straight. (The base body's own chart is
    too coarse there.) The same clothes maker, its points along the seam doubled, and `g` with them."""
    f, turn_ = w.b["f"], np.arctan2(w.o, (613 - w.z) * 1.15)
    over = np.ptp(turn_[f], axis=1) > math.pi
    far = np.unique(f[over][turn_[f[over]] < 0])
    again = np.arange(len(w.v))
    again[far] = len(w.v) + np.arange(len(far))
    f = np.concatenate([f[~over], np.where(turn_[f[over]] < 0, again[f[over]], f[over])])
    ix = np.concatenate([np.arange(len(w.v)), far])
    q = object.__new__(type(w))
    q.__dict__.update(w.__dict__)
    q.v, q.w, q.t = w.v[ix], w.w[ix], w.t[ix]
    q.b = dict(w.b, f=f, n=w.b["n"][ix], uv=np.stack([np.concatenate([turn_, turn_[far] + math.tau]) / math.tau, w.r[ix] / 400], 1))
    return q, g[ix]


def plate_shell(w, name, g, lift, size, paint, times=60, mat="steel", pipe=1.5, roll="roll", only=None):
    """Plate over the body: its own calm normals, or every muscle under it would show in the mirror; a rolled edge, for the cut itself is a saw."""
    b, w.b = w.b, dict(w.b, n=calm(w.v, w.b["f"], times))
    chart("roll", 48, 96, lambda q: mixed(mixed(np.repeat(WORN[None], len(q.p), 0), SHEEN, 0.7 * smooth(-q.n[:, 1], -0.1, 0.0)), PLATE_LOW, 0.8 * smooth(-q.n[:, 1], 0.45, 0.55)))
    chart("bone", 48, 96, gilt)
    w.piped(name, g, lift, size, paint, mat, roll, thick=pipe, calm_=16, only=only)
    w.b = b


def ring(name, rows, table, out, chart_, w, mat="steel", nu=64, square=1.2, shape=None, inner=True, extra=None):
    """A band round the body at `rows`, `out` px off `table` (row, half, front, back). `shape(a)`: px every row is let down at a turn (0 before)."""
    v = h.rings(table, np.clip(rows, table[0][0], table[-1][0]), nu, square=square)
    m = v[:, :-1].mean(1)[:, None]
    v = v + unit((v - m) * P(1, 0, 1)) * np.asarray(out, float)[:, None, None] * S
    a = np.linspace(0, math.tau, nu + 1)
    r = np.asarray(rows, float)[:, None] + (shape(a)[None] * np.linspace(0, 1, len(rows))[:, None] if shape else 0)
    v[..., 1] = h.Y(r) + np.zeros_like(v[..., 1])
    p, f = v.reshape(-1, 3), quads(nu + 1, len(rows))
    f = outward(p, f, np.repeat(m[:, 0], nu + 1, 0)[f].mean(1))
    n = normals(p, f)
    ww = w(p)
    put(name, p, f, grid_uv(nu + 1, len(rows)), chart_, ww, mat, n=n, extra=extra, keep=True)
    if inner:
        put(name + "in", p - n * 0.0014, f[:, ::-1], grid_uv(nu + 1, len(rows)), "dark", ww, "liner", n=-n)


def under(w):
    """Black mail and quilted cloth beneath the plate, and gloves."""
    t, r = w.t, w.r

    def mail(q):
        r, o = row(q.p), off(q.p)
        c = np.repeat(CLOTH[None], len(r), 0)
        x = np.where(q.arm > 0, np.arctan2(q.n[:, 0], q.n[:, 2]) * 22, o + zed(q.p) * np.sign(o) * 0.7)
        y = np.where(q.arm > 0, q.arm * 130, r)
        k = np.floor(y / 3.4)
        d = np.hypot((x + 2.3 * (k % 2)) % 4.6 - 2.3, (y - k * 3.4 - 1.2) * 1.2)
        c = mixed(c, CLOTH_LIT, 0.75 * line(d - 1.7, 0.34, 0.25))
        return mixed(c, CLOTH_LOW, 0.7 * smooth(-q.n[:, 1], 0.2, 0.32))

    b, w.b = w.b, dict(w.b, n=calm(w.v, w.b["f"], 40))
    w.shell("mail", np.minimum(np.minimum(r - 184, 470 - r), (1.86 - t) * 109), 1.6, (1300, 1300), mail, "cloth", even=True)
    w.b = b

    def glove(q):
        c = np.repeat(CLOTH[None], len(q.p), 0)
        c = mixed(c, CLOTH_LIT, 0.8 * smooth(q.n[:, 1], 0.3, 0.4))
        out = smooth(q.n[:, 0] * -np.sign(off(q.p)), 0.25, 0.35) * (q.arm > 2.36)
        c = mixed(c, PLATE, out)
        c = mixed(c, WORN, 0.8 * out * line((q.arm * 109 / 7.5) % 1 - 0.5, 0.07, 0.04))
        return mixed(c, CLOTH_LOW, 0.8 * smooth(-q.n[:, 1], 0.25, 0.35))

    w.shell("glove", np.where(t > 0, (t - 1.80) * 109, -12), 1.1, (900, 900), glove, "cloth", even=True)


def legs(w):
    outfits.trousers(w, CLOTH, CLOTH_LOW)
    r, t, z, a = w.r, w.t, w.z, np.abs(w.o)
    for s, sg in (("L", 1), ("R", -1)):
        mid = curve(h.LEGS, np.clip(r, 470, 930))[:, 0]
        away = np.where(w.o * sg > 0, a - mid, -99)
        # The thigh plate: before and outside, free behind and between the legs.
        g = np.where(t > -0.5, -12, np.minimum(np.minimum(r - 540, 664 + 6 * np.cos(away / 14) - r), np.minimum(624 - z + 0.6 * away, away + 27)))
        plate_shell(w, "cuisse" + s, np.clip(g, -12, 12), 4.4, (420, 520), lambda q: steel(q, q.g, 1.0, rim=1.2), mat="black")
    shape = outfits.boots(w, None, PLATE, PLATE_LOW, PLATE_LIT, point=1.0)
    was_n = None

    def sabaton(q):
        y = np.interp(q.fr, [744, 895, 912, 938, 960, 987], [738, 884, 902, 928, 950, 968])
        z = 635 + (q.fz - 629) / 1.15
        c = steel(q, None, 2.0, 0.7)
        s = z + (y - 925) * 0.55 - 0.012 * q.fx**2  # four lames over the instep, a plain cap before them
        on = (y > 898) & (y < 963)
        for at__ in (572, 588, 604, 620):
            c = mixed(c, PLATE_LOW, 0.8 * smooth(s - at__, 0.2, 0.6) * (1 - smooth(s - at__, 3.0, 4.5)) * on)
            c = mixed(c, gilt(q), 0.95 * line(s - at__ + 0.5, 0.95, 0.3) * on)
        return mixed(c, PLATE_LOW * 0.7, smooth(y, 962, 963))

    h.model.charts["boot"]["paint"] = sabaton
    # Greaves from under the knee to the ankle.
    lo, hi = 712.0, 904.0
    ro = np.concatenate([[lo, lo + 0.3], np.linspace(lo + 5, hi - 5, 13), [hi - 0.3, hi]])
    out = np.concatenate([[1.0, 4.6], np.interp(np.linspace(0, 1, 13), [0, 0.15, 0.6, 0.9, 1], [4.4, 3.6, 3.2, 3.2, 4.4]), [4.6, 0.4]])

    def greave(q):
        e = np.minimum(q.fr - lo, hi - q.fr)
        fr = 1 - smooth(q.n[:, 2], -0.1, 0.1)
        c = steel(q, e, 3.0, rim=1.3)
        c = mixed(c, PLATE_LOW, 0.9 * fr * smooth(q.fx, 0.2, 0.7) * (1 - smooth(q.fx, 4.5, 6)))
        c = mixed(c, gilt(q), 0.95 * line(q.fx, 1.0, 0.3) * fr * (e > 3))
        for y0 in (0, 13, 26):  # a wing drawn over the shin, three feathers to a side
            c = mixed(c, GOLD, 0.9 * fr * pen([(1.5, 776 + y0 * 1.6), (9, 758 + y0 * 1.5), (19, 736 + y0 * 1.5)], np.abs(q.fx), q.fr, 1.3 - y0 * 0.015, 0.3))
        return mixed(c, PLATE_LOW, (1 - fr) * 0.8 * line(q.fx, 0.5))

    chart("greave", 620, 620, greave)
    for s, sg in (("L", 1), ("R", -1)):
        v, more = shape(ro, out, s, sg)
        a_ = np.linspace(0, math.tau, 41)
        front = np.exp(-((np.minimum(a_, math.tau - a_) / 0.7) ** 2))
        v[..., 2] -= S * 2.6 * np.exp(-((np.minimum(a_, math.tau - a_) / 0.3) ** 2))  # its keel
        cen = np.repeat(v[:, :-1].mean(1), 41, 0)
        p, f = v.reshape(-1, 3), quads(41, len(ro))
        put("greave" + s, p, outward(p, f, cen[f].mean(1)), grid_uv(41, len(ro)), "greave", w.on(f"Bip_{s}_LowerLeg")(p), "black", extra=more, keep=700)
        # The knee: a small round shield with a fin of ivory.
        knee = rig.POSED[f"Bip_{s}_LowerLeg"]
        c, n = XYZ(sg * 52.6, 690, 606), None
        b, k = np.meshgrid(np.linspace(0, math.tau, 33), np.linspace(0, 1, 9))
        el = k * 1.32
        x, y, z_ = np.sin(el) * np.sin(b), np.sin(el) * np.cos(b), np.cos(el)
        up_ = np.where(y > 0, 36, 31) * (1 + 0.10 * np.cos(b * 2))
        v = np.stack([c[0] + x * 34 * S, c[1] + y * up_ * S, c[2] - z_ * 40 * S], -1)
        v[..., 2] -= 3.0 * S * np.exp(-((x / 0.16) ** 2))
        p, f = v.reshape(-1, 3), quads(33, 9)
        f = outward(p, f, c)
        ww = Weights(rig, len(p)).add(f"Bip_{s}_LowerLeg", 0.6).add(f"Bip_{s}_UpperLeg", 0.4).done()
        put("knee" + s, p, f, np.stack([(x.ravel() + 1) / 2, (1 - y.ravel()) / 2], 1), "knee", ww, "black", n=normals(p, f), extra=dict(e=(1 - k.ravel()) * 44), keep=True)
        put("kneein" + s, p - normals(p, f) * 0.0015, f[:, ::-1], np.stack([(x.ravel() + 1) / 2, (1 - y.ravel()) / 2], 1), "dark", ww, "liner", n=-normals(p, f))
    chart("knee", 300, 300, lambda q: steel(q, q.e, 4.0, rim=1.4))


FAULD = [[300, 92, 536, 672], [330, 80, 540, 658], [352, 72.5, 542, 652], [372, 72, 541, 653], [396, 76, 538.5, 658], [420, 82, 536, 664], [450, 89, 533, 669], [480, 94, 532, 672]]


# A dragon's wing, from the stone outward and up: its outline, the shaded skin between the fingers, the fingers (his left; y down from the stone).
WING = [(5, -4), (13, -20), (27, -33), (45, -37), (68, -36), (57, -25), (52, -17), (62, -12), (69, -3), (55, -5), (46, 0), (51, 9), (52, 20), (41, 12), (32, 13), (31, 22), (26, 32), (20, 20), (12, 12), (6, 8)]
WING_SHADE = [[(27, -29), (54, -23), (50, -17), (30, -24)], [(24, -22), (52, -8), (45, -1), (24, -16)], [(20, -16), (42, 8), (32, 11), (18, -10)], [(15, -10), (28, 18), (22, 20), (12, -2)]]
WING_BONES = [[(5, -2), (13, -19), (27, -32), (45, -35.5), (67, -35.5)], [(26, -31), (48, -19), (68, -4)], [(23, -27), (42, -4), (51.5, 19)], [(17, -21), (25, 4), (26, 31)]]


def trunk(w):
    r, o, z, t, a = w.r, w.o, w.z, w.t, np.abs(w.o)
    hold = w.hold(k=12)
    # The breastplate stands off the man under it: a broad chest that comes to a keel, close at the waist.
    keep_v = w.v
    w.v = swell(keep_v, calm(keep_v, w.b["f"], 40), a, r, [(30, 236, 34, 40, 5.5, -1), (0, 262, 7, 70, 3.0, -1), (0, 232, 60, 36, 3.0, 1)], S)
    over = np.interp(a, [0, 14, 30, 46, 60, 74, 96], [206, 205, 200, 194, 192, 198, 212])
    g = np.where(w.back < 0.5, r - over, r - 192)
    g = np.minimum(g, np.where(t > -0.5, np.minimum((0.05 - t) * 109, 12), 12))
    g = np.minimum(g, (338 + 14 * np.exp(-((a / 26) ** 2)) - r) * 0.9)

    def breast(q):
        o, r = off(q.p), row(q.p)
        a = np.abs(o)
        fr = 1 - smooth(q.n[:, 2], 0.0, 0.2)
        c = np.repeat(PLATE[None], len(r), 0)
        # Drawn as a painter lights it: the chest's upper planes mirror the sky, a hard horizon, dark under it; the flanks turn away.
        c = cut_folds(c, a, r, [[(3, 214), (20, 208), (44, 204), (70, 208), (74, 226), (60, 238), (34, 246), (14, 250), (3, 246)]], PLATE_LIT, 0.95 * fr)
        c = cut_folds(c, a, r, [[(3, 247), (14, 251), (34, 247), (60, 239), (76, 224), (80, 244), (66, 268), (40, 280), (16, 284), (3, 280)]], PLATE_LOW, 0.8 * fr)
        c = cut_folds(c, o, r, [[(28, 212), (38, 209), (33, 243), (24, 246)], [(43, 208), (46, 207.6), (41, 239), (38, 240)], [(-50, 208), (-46, 207), (-44, 236), (-48, 235)]], SHEEN, 0.9 * fr)
        c = cut_folds(c, a, r, [[(10, 292), (34, 286), (56, 276), (50, 300), (30, 312), (10, 318)]], PLATE_LIT, 0.55 * fr)
        c = mixed(c, PLATE_LOW, 0.85 * smooth(np.abs(q.n[:, 0]), 0.78, 0.83))
        c = mixed(c, PLATE_LIT, 0.8 * line(np.abs(q.n[:, 0]) - 0.92, 0.025, 0.012) * (r > 215))
        # Behind: shoulder blades and the spine's groove.
        bk = 1 - fr
        c = cut_folds(c, a, r, [[(8, 206), (30, 200), (56, 204), (66, 222), (46, 246), (22, 240)]], PLATE_LIT, 0.8 * bk)
        c = cut_folds(c, a, r, [[(8, 244), (24, 243), (46, 249), (62, 236), (58, 270), (34, 300), (10, 310)]], PLATE_LOW, 0.7 * bk)
        c = mixed(c, PLATE_LOW, 0.9 * line(a, 0.8) * bk)
        c = mixed(c, WORN, 0.9 * line(a, 0.6, 0.3) * fr * smooth(r, 284, 290))
        # Two wings of gold spread from the heart stone over his chest.
        x, y = a, r - 262
        g_ = inside(WING, x, y)
        c = mixed(c, PLATE_LOW, 0.9 * fr * smooth(g_, -1.6, -1.1))
        gold = mixed(np.repeat(GOLD[None], len(r), 0), GOLD_LOW, 0.9 * smooth(np.max([inside(k, x, y) for k in WING_SHADE], 0), -0.3, 0.3))
        for way in WING_BONES:
            gold = mixed(gold, GOLD_DEEP, 0.9 * pen([(u + 0.9, v + 1.0) for u, v in way], x, y, 1.0, 0.25))
            gold = mixed(gold, GOLD_LIT, 0.95 * pen(way, x, y, 1.15, 0.25))
        c = mixed(c, gold, fr * smooth(g_, -0.3, 0.3))
        for pts, wd in (([(8, 312), (32, 306), (62, 286)], 1.3), ([(8, 322), (30, 317), (54, 302)], 1.0)):
            c = mixed(c, PLATE_LOW, 0.9 * fr * pen(pts, a, r, wd + 0.9, 0.3))
            c = mixed(c, GOLD, fr * pen(pts, a, r, wd, 0.25))
        return mixed(c, PLATE_LOW, 0.9 * line(q.g - 3.4, 0.6))

    flat, g = unrolled(w, np.clip(g, -12, 12))
    plate_shell(flat, "breast", g, 7.0, (2300, 640), breast, 90, "black", pipe=1.9, roll="bone", only=lambda c: np.abs(off(c)).mean() < 66)
    w.v = keep_v
    front = next(q["v"] for q in h.model.parts if q["name"] == "breast")
    z_ = zed(front[(np.abs(off(front)) < 9) & (np.abs(row(front) - 262) < 12) & (zed(front) < 600)]).min()
    jewel("heart", (0, 262, z_ - 0.6), 9.0, 13.0, hold, 6.0)
    # Three lames round the waist, each under the one above.
    chart("lame", 1000, 110, lambda q: steel(q, np.minimum((1 - q.uv[:, 1]) * 34, 9), 5.0, 0.9, rim=1.3))
    for i, (r0, r1, o0, o1) in enumerate(((322, 356, -10.0, -1.5), (350, 378, -9.0, 2.0), (372, 402, -6.5, 5.2))):
        point = lambda a, i=i: 12 * np.exp(-((np.minimum(a, math.tau - a) / 0.5) ** 2))
        ring(f"lame{i}", np.linspace(r0, r1, 5), FAULD, np.linspace(o0, o1, 5), "lame", hold, "black", shape=point)
    # The gorget: one piece, a collar of steel that runs out over the collarbones; its rims are ivory.
    a = np.linspace(0, math.tau, 65)
    f_ = (1 + np.cos(a)) / 2  # 1 before, 0 behind
    sd = np.abs(np.sin(a))
    levels = [(-0.02, 30.5, 580, 648, 178 * f_ + 164 * (1 - f_)), (0.0, 32.6, 577.6, 650.4, 177 * f_ + 163 * (1 - f_)), (0.5, 33.6, 576.5, 652, 186 * f_ + 174 * (1 - f_) - 2 * sd), (1.0, 38, 571.5, 656, 197 * f_ + 184 * (1 - f_) - 5 * sd),
              (1.5, 50, 562, 667, 207 * f_ + 191 * (1 - f_) - 11 * sd), (2.0, 63, 551.5, 677, 223 * f_ + 201 * (1 - f_) - 21 * sd), (2.03, 63, 553.5, 675, 224.5 * f_ + 202.5 * (1 - f_) - 21 * sd)]
    ks = np.array([-0.02, 0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2.0, 2.03])
    tab = lambda i: np.array([np.interp(ks, [q[0] for q in levels], [q[i] for q in levels])]).T
    rows = np.stack([np.interp(ks, [q[0] for q in levels], [q[4][m] for q in levels]) for m in range(65)], 1)
    v = XYZ(tab(1) * np.sin(a), rows, (tab(2) + tab(3)) / 2 - (tab(3) - tab(2)) / 2 * np.cos(a))
    p, f = v.reshape(-1, 3), quads(65, len(ks))
    # Its skirt lies on the breastplate all round.
    b = next(q for q in h.model.parts if q["name"] == "breast")
    far = np.repeat(ks, 65)
    p0_ = p.copy()
    for turn_ in range(5):
        off_ = np.zeros_like(p)
        for i in np.nonzero(far >= 1.2)[0]:
            q = ((b["v"] - p[i]) ** 2).sum(1).argmin()
            d = (p[i] - b["v"][q]) @ b["n"][q] / S
            lies = 1.6 if far[i] > 2.01 else 3.6
            off_[i] = b["n"][q] * max(lies - d, 0) * S
        if turn_ < 4:  # what one point is lifted its neighbours are too: no dents
            g = off_.reshape(len(ks), 65, 3)
            for _ in range(16):
                g[:, :-1] = (np.roll(g[:, :-1], 1, 1) + 2 * g[:, :-1] + np.roll(g[:, :-1], -1, 1)) / 4
                g[5:-1] = (g[4:-2] + 2 * g[5:-1] + g[6:]) / 4
                g[:, -1] = g[:, 0]
        p = p + off_
        up_ = p - p0_  # over the shoulder the nearest place of the plate is its cut edge: what is lifted there would stand up as a peak
        up_[:, 1] = np.minimum(up_[:, 1], 3.0 * S)
        p = p0_ + up_
    f = outward(p, f, np.repeat(XYZ(0, 215, 613)[None], len(f), 0))
    n = normals(p, f)

    def neck(q):
        c = steel(q, None, 7.0, 0.35)
        for e, m in ((q.k * 21, 1), ((2.0 - q.k) * 26, 1)):
            c = mixed(c, PLATE_LOW, 0.9 * line(e - 4.2, 0.6))
            c = mixed(c, mixed(GOLD, GOLD_LOW, 0.7 * smooth(np.abs(q.n[:, 0]), 0.8, 0.85)), 1 - smooth(e, 3.2, 3.6))
        return c

    chart("gorget", 1000, 330, neck)
    ww = Weights(rig, len(p))
    ww.w = near(rig, p, w.v, w.w, 14, (w.arm < 0.05) & (w.r > 186)).w
    ww.add("Bip_C_Neck", 0.0)
    grid = np.stack([np.tile(a / math.tau, len(ks)), np.repeat((ks + 0.02) / 2.05, 65)], 1)
    put("gorget", p, f, grid, "gorget", ww.done(), "black", n=n, extra=dict(k=np.repeat(ks, 65)), keep=True)
    put("gorgetin", p - n * 0.002, f[:, ::-1], grid, "dark", ww.done(), "liner", n=-n)


def belt_(w):
    hold = w.hold(k=12)
    outfits.belt(w, hold, CLOTH, CLOTH_LOW, CLOTH_LIT, GOLD_DEEP, buckle=False, wide=1.15)
    # Its boss: the dragon on a round of dark steel, held by an ivory ring.
    zb = 531.0
    prof = [(0.01, 5.2), (0.45, 4.8), (0.72, 3.8), (0.78, 3.4), (0.84, 4.8), (0.95, 4.6), (1.0, 2.8), (1.01, -3)]
    a = np.linspace(0, math.tau, 41)
    v = np.stack([XYZ(19 * k * np.sin(a), 412 - 19 * k * np.cos(a), zb - q) for k, q in prof])
    p = v.reshape(-1, 3)

    def boss(q):
        x, y = off(q.p), row(q.p) - 412
        k = np.hypot(x, y)
        c = mixed(PLATE, PLATE_LIT, smooth(-(x * 0.5 + y), 3, 5) * 0.8)
        c = crest(c, x, y, 21)
        rimmed = mixed(mixed(GOLD, GOLD_LIT, smooth(-(x * 0.4 + y), 5, 8)), GOLD_LOW, smooth(x * 0.4 + y, 7, 10))
        return mixed(np.where((k > 14.6)[:, None], rimmed, c), INK, 0.85 * line(k - 14.6, 0.5))

    chart("boss", 260, 260, boss)
    one = XYZ(0, 412, zb)
    put("boss", p, outward(p, quads(41, len(prof)), one + P(0, 0, 0.03)), np.stack([off(p) / 40 + 0.5, (row(p) - 412) / 40 + 0.5], 1), "boss", hold(np.repeat(one[None], len(p), 0)), "ivory", keep=True)


def scales_(c, q, k, y, e):
    """Dragon's scales of black steel, each with a bright lower edge, in rows that lie over each other."""
    tall, wide = 17.0, 21.0
    v = (q.r - w_top) / tall
    j = np.floor(v)
    best = np.repeat(PLATE_LOW[None], len(v), 0)
    # Each place is covered by the row above it where that one's scale still reaches down.
    for n in (1, 0):
        i = j - n
        x = (q.front / wide + 0.5 * (i % 2)) % 1 - 0.5
        y_ = (v - i) * tall  # from this scale's root
        reach = tall * (1.46 - 1.75 * np.abs(x) ** 1.9 * 1.6)
        d = reach - y_
        s = mixed(np.repeat(PLATE[None], len(v), 0), PLATE_LIT, 0.95 * smooth(-(x + 0.10), 0.0, 0.03) * smooth(d, 3, 4))
        s = mixed(s, SHEEN, 0.75 * line(x + 0.24, 0.035, 0.015) * smooth(d, 5, 7) * smooth(y_, 6, 9))
        s = mixed(s, PLATE_LOW, 0.8 * smooth(np.abs(x), 0.40, 0.46))
        s = mixed(s, WORN, 1 - smooth(d / np.hypot(1, tall * 5.32 * np.abs(x) ** 0.9 / wide), 0.75, 1.15))
        if n == 0:
            s = mixed(s, PLATE_LOW, 0.7 * (1 - smooth(y_ - (tall * (1.46 - 2.8 * np.abs((x + 1) % 1 - 0.5) ** 1.9) - tall), 0.5, 3.0)))
            best = np.where((d > 0)[:, None], s, best) if n == 1 else np.where((above <= 0)[:, None], s, best)
        else:
            above = d
            best = np.where((d > 0)[:, None], s, best)
    return np.where((e > 7.5)[:, None], best, c)


w_top = 404.0


def tassets(w):
    outfits.tails(w, CLOTH, CLOTH_LOW, CLOTH_LIT, GOLD, GOLD_LOW, hem=640, longer=lambda k: 26 * smooth(k, 0.25, 1.0) - 14 * np.exp(-k / 0.08), inside=CRIM_LOW, amp=1.2, mat="black", border=6.2, paint_more=scales_)

    def cloth(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = np.repeat(WHITE[None], len(x), 0)
        c = cut_folds(c, x * 30, y * 260, [[(-16, 0), (-9, 0), (-11, 120), (-14, 260), (-19, 260), (-17, 120)], [(9, 0), (15, 0), (17, 130), (16, 260), (11, 260), (12, 130)]], WHITE_LOW, 0.9)
        c = cut_folds(c, x * 30, y * 260, [[(-7, 20), (-3, 20), (-4, 160), (-6, 240)], [(3, 90), (7, 90), (8, 260), (4, 260)]], WHITE_LIT, 0.7)
        c = mixed(c, WHITE_DEEP, 0.9 * (1 - smooth(y, 0.05, 0.08)))
        c = crest(c, x * 21, (y - 0.66) * 300, 38, GOLD, GOLD_LOW)
        e = np.minimum((1 - np.abs(x)) * 21, (1 - y) * 300 - 9 * np.abs(x))
        c = mixed(c, INK, 0.7 * line(e - 3.6, 0.35))
        return mixed(c, GOLD, 1 - smooth(e, 3.0, 3.3))

    outfits.banner(w, "tabard", [(0, 412, 538), (0, 430, 535), (0, 465, 529), (0, 520, 529), (0, 590, 532), (0, 660, 536), (0, 712, 540)], (19, 21, 22, 23, 24, 25), (452, 690), "Bip_C_Hips", "Coat_Q_", cloth, "white", size=(320, 1300))


def arms(w):
    # Vambraces that widen to the elbow, a cop over it, plates on the back of the hand.
    lo, hi = 1.20, 1.90

    def vamb(q):
        a, t = q.uv[:, 0] * math.tau, q.t
        q.n = np.stack([-0.98 * np.cos(a), np.full(len(a), 0.08), 0.98 * np.sin(a)], 1)  # as round as it was meant, not as the muscles under it
        c = steel(q, np.minimum(t - lo, hi - t) * 109, 8.0, rim=1.3)
        k = np.cos(a)
        c = mixed(c, WORN, 0.9 * line(a - np.where(a > 4, math.tau, 0), 0.035, 0.015) * smooth(t, lo + 0.04, lo + 0.06))
        c = mixed(c, PLATE_LOW, 0.8 * smooth(np.abs(a - math.tau * 0.5), 0.52, 0.46))
        return mixed(c, gilt(q), line(t - 1.80, 0.018, 0.004) * (np.abs(a - math.pi) > 0.6))

    chart("vamb", 560, 460, vamb)
    limb = w.limb

    def even(s, ts):
        """The arm as a smooth taper: a steel tube is not the muscle in it."""
        c, d, x, y, rx, ry = limb(s, ts)
        fit = lambda q, n: np.polyval(np.polyfit(ts, q, n), ts)
        return np.stack([fit(c[:, i], 2) for i in range(3)], 1), d, x, y, fit(rx, 2), fit(ry, 2)
    j = rig.POSED
    for s, sg in (("L", 1), ("R", -1)):
        w.limb = even
        w.tube("vamb" + s, s, [(1.20, 1.0), (1.205, 3.8), (1.3, 4.2), (1.55, 4.6), (1.8, 4.4), (1.89, 5.6), (1.90, 2.6)], 28, "vamb", mat="black", back="dark")
        w.limb = limb
        e = j[f"Bip_{s}_LowerArm"]
        d = unit(j[f"Bip_{s}_Hand"] - j[f"Bip_{s}_UpperArm"])
        out = unit(np.cross(d, P(0, 0, 1)) * (1 if s == "R" else 1))
        out = out if out[0] * -sg > 0 else -out
        n = unit(out * 0.55 + P(0, 0, 1) * 0.83)  # it looks outward and back, where the elbow is
        s1 = unit(np.cross(d, n))
        b, k = np.meshgrid(np.linspace(0, math.tau, 29), np.linspace(0, 1, 8))
        el = k * 1.28
        x, y, zz = np.sin(el) * np.sin(b), np.sin(el) * np.cos(b), np.cos(el)
        v = e + S * ((x * 32)[..., None] * s1 + (y * 38)[..., None] * d + (zz * 38 + 3 * np.exp(-((x / 0.18) ** 2)))[..., None] * n)
        p, f = v.reshape(-1, 3), quads(29, 8)
        f = outward(p, f, e)
        ww = Weights(rig, len(p)).add(f"Bip_{s}_LowerArm", 0.5).add(f"Bip_{s}_UpperArm", 0.5).done()
        put("cop" + s, p, f, np.stack([(x.ravel() + 1) / 2, (y.ravel() + 1) / 2], 1), "cop", ww, "black", n=normals(p, f), extra=dict(e=(1 - k.ravel()) * 38), keep=True)
        put("copin" + s, p - normals(p, f) * 0.0015, f[:, ::-1], np.stack([(x.ravel() + 1) / 2, (y.ravel() + 1) / 2], 1), "dark", ww, "liner", n=-normals(p, f))
        # The glove of the Dragonhearts: on the back of the hand the white dragon in a frame of gold. Only that blood wears it.
        nx = calm(w.v, w.b["f"], 8)[:, 0] * -sg
        t = np.where(w.o * sg > 0, w.t, -1.0)
        g = np.where(t > 0, np.minimum(np.minimum(t - 1.93, 2.40 - t) * 109, (nx - 0.22) * 15), -12)
        some = (g > 0) & (t > 2.0) & (t < 2.3)
        zc = float(zed(w.v[some]).mean())

        def back_of(q, sg=sg, zc=zc):
            x, y = (zed(q.p) - zc - 2.5) * sg, (q.arm - 2.13) * 109
            c = mixed(np.repeat(CLOTH_LOW[None], len(q.p), 0), CLOTH, smooth(q.n[:, 1], -0.1, 0.1))
            for e in (-19.5, 22.5):
                c = mixed(c, GOLD, line(y - e - 0.012 * x * x, 0.55, 0.2))
            return crest(c, x, y, 31, WHITE_LIT, WHITE_LOW)

        b = w.b
        w.b = dict(b, n=calm(w.v, b["f"], 12), uv=np.stack([zed(w.v) / 100, w.t], 1))
        w.shell("hand" + s, np.clip(g, -12, 12), 2.4, (480, 560), back_of, "cloth")
        w.b = b
    chart("cop", 220, 220, lambda q: steel(q, q.e, 10.0, rim=1.3))


def pauldrons(w):
    """Over each shoulder one great plate and two lames; from it a folded wing of steel rises, three long blades."""
    j = rig.POSED

    def finger(q):
        c = gilt(q)
        mid = np.minimum(np.abs(q.uv[:, 0] - 0.5), np.minimum(q.uv[:, 0], 1 - q.uv[:, 0]))
        c = mixed(c, GOLD_DEEP, 0.9 * line(mid - 0.055, 0.012, 0.006) * smooth(q.t, 0.0, 0.1) * (1 - smooth(q.t, 0.7, 0.85)))
        return mixed(c, GOLD_LIT, 0.8 * (1 - smooth(mid, 0.03, 0.04)) * (1 - smooth(q.t, 0.7, 0.85)))

    chart("blade", 320, 420, finger)

    def skin(q):
        c = mixed(np.repeat(CRIM_LOW[None], len(q.k), 0), CRIM_DEEP, 0.9 * smooth(0.55 - q.k, 0.0, 0.05))
        c = mixed(c, CRIM, 0.9 * inside_(q.u, 0.42, 0.62) * smooth(q.k, 0.45, 0.8))
        c = mixed(c, CRIM_DEEP, 0.8 * (1 - smooth(np.minimum(q.u, 1 - q.u), 0.08, 0.16)))
        return mixed(c, gilt(q), smooth(q.k, 0.90, 0.92))

    inside_ = lambda x, a, b: smooth(x, a, a + 0.03) * (1 - smooth(x, b, b + 0.03))
    chart("wingskin", 300, 260, skin)

    def great(q):
        e = (1 - q.uv[:, 1]) * 62
        c = steel(q, None, 11.0)
        rim = np.minimum(e, np.minimum(np.minimum(q.uv[:, 0], 1 - q.uv[:, 0]) * 150, q.uv[:, 1] * 62))
        # Three rows of scales cut into its lower half.
        u, v = q.uv[:, 0] * 11, (q.uv[:, 1] - 0.46) * 6.2
        i = np.floor(v)
        x = (u + 0.5 * (i % 2)) % 1 - 0.5
        d = v - i - (0.98 - 1.9 * np.abs(x) ** 2)
        on = (v > 0) & (i < 3) & (rim > 5)
        c = mixed(c, PLATE_LOW, 0.9 * line(d, 0.13, 0.04) * on)
        c = mixed(c, WORN, 0.8 * line(d + 0.18, 0.05, 0.03) * on)
        c = mixed(c, PLATE_LOW, 0.9 * line(rim - 3.6, 0.6))
        return mixed(c, mixed(GOLD, GOLD_LOW, 0.8 * smooth(-q.n[:, 1], -0.05, 0.05)), 1 - smooth(rim, 2.5, 2.9))

    chart("great", 900, 420, great)
    chart("shlame", 700, 130, lambda q: steel(q, np.minimum((1 - q.uv[:, 1]) * 28, np.minimum(q.uv[:, 0], 1 - q.uv[:, 0]) * 110), 12.0, rim=1.3))
    for s, sg in (("L", 1), ("R", -1)):
        c = XYZ(sg * 95, 226, 632)
        side, up, back = P(-sg, 0, 0), P(0, 1, 0), P(0, 0, 1)
        # u: from before over the top to behind; k: from the neck outward and down.
        u, k = np.meshgrid(np.linspace(-1.95, 1.95, 41), np.linspace(0, 1, 15))
        b = np.radians(np.interp(k, [0, 1], [128, 2]))  # 90: straight up, 0: outward
        tip = 0.16 * np.cos(u * 0.8) * k**2
        rad = 1 + 0.05 * smooth(k, 0.12, 0.0) + 0.05 * smooth(k, 0.9, 1.0)
        cu, su = np.cos(u * 0.86), np.sin(u * 0.86)
        # A shell: the arc b in the plane (side, up), swung forward and back by u.
        dx, dy = np.cos(b - tip), np.sin(b - tip)
        v = c + S * rad[..., None] * ((dx * (0.35 + 0.65 * cu) * 53)[..., None] * side + ((dy * (0.30 + 0.70 * cu) * 45) - 14 * (1 - cu))[..., None] * up + (su * 55 * (0.75 + 0.25 * np.sin(np.clip(b, 0, math.pi))))[..., None] * back)
        p, f = v.reshape(-1, 3), quads(41, 15)
        f = outward(p, f, c - up * 0.02)
        n = normals(p, f)
        ww = Weights(rig, len(p)).add(f"Bip_{s}_Shoulder", 0.8).add(f"Bip_{s}_UpperArm", 0.2).done()
        put("great" + s, p, f, grid_uv(41, 15), "great", ww, "black", n=n, keep=True)
        put("greatin" + s, p - n * 0.002, f[:, ::-1], grid_uv(41, 15), "dark", ww, "liner", n=-n)
        p0, d = j[f"Bip_{s}_UpperArm"], j[f"Bip_{s}_LowerArm"] - j[f"Bip_{s}_UpperArm"]
        x = unit(np.cross(unit(d), back))
        x = x if x[0] * -sg > 0 else -x
        for i, (t0, t1, r0, r1) in enumerate(((0.16, 0.46, 38, 43), (0.38, 0.70, 34, 38.0))):
            u2, k2 = np.meshgrid(np.linspace(-1.75, 1.75, 29), np.linspace(0, 1, 6))
            r2 = r0 + (r1 - r0) * np.sin(k2 * math.pi / 2)
            q = p0 + d * (t0 + (t1 - t0) * k2 + 0.07 * np.cos(u2 * 0.9) * k2)[..., None] + (x * (np.cos(u2) * r2 * 0.98)[..., None] + back * (np.sin(u2) * r2 * 1.06)[..., None]) * S
            p, f = q.reshape(-1, 3), quads(29, 6)
            f = outward(p, f, p0 + d * 0.35)
            n, wl = normals(p, f), w.on(f"Bip_{s}_UpperArm")(p)
            put(f"shlame{i}{s}", p, f, grid_uv(29, 6), "shlame", wl, "black", n=n, keep=True)
            put(f"shlame{i}in{s}", p - n * 0.0016, f[:, ::-1], grid_uv(29, 6), "dark", wl, "liner", n=-n)
        # The horns: a great one outward and up, two smaller behind it.
        hold = lambda p: Weights(rig, len(p)).add(f"Bip_{s}_Shoulder", 0.8).add(f"Bip_{s}_UpperArm", 0.2).done()
        fingers = ([(90, 192, 632, 6, 3), (108, 174, 634, 7.5, 3.4), (128, 150, 640, 6.5, 3), (145, 122, 650, 4, 2.2), (154, 88, 664, 0.3, 0.3)],
                   [(98, 202, 641, 5.5, 3), (122, 187, 645, 7, 3.2), (148, 168, 652, 6, 2.8), (170, 142, 663, 3.6, 2), (184, 110, 680, 0.3, 0.3)],
                   [(104, 214, 650, 5, 2.6), (131, 206, 655, 6.2, 2.8), (158, 192, 663, 5.2, 2.4), (181, 170, 676, 3, 1.8), (197, 142, 694, 0.3, 0.3)],
                   [(104, 226, 656, 4.5, 2.4), (130, 225, 662, 5.5, 2.4), (156, 219, 671, 4.6, 2), (177, 206, 684, 2.6, 1.6), (194, 186, 700, 0.3, 0.3)])
        ways = []
        for i, pts in enumerate(fingers):
            a0, r0, z0 = pts[0][:3]  # drawn in: it is worn at court, not flown with
            pts = [(a0 + (a - a0) * 0.86, r0 + (r - r0) * 0.86, z0 + (z - z0) * 0.86, b * 1.12, d) for a, r, z, b, d in pts]
            blade(f"wing{i}{s}", [(sg * a, r, z, b, d) for a, r, z, b, d in pts], (sg * 70, 240, 730), hold)
            q = np.array([(sg * a, r, z) for a, r, z, _b, _d in pts], float)
            ways.append(lambda x, q=q: XYZ(*np.stack([curve(np.c_[np.linspace(0, 1, 5), q], x)[..., m] for m in range(3)], 0)))
        for i in range(3):  # the skin hangs from finger to finger, cut round between their tips
            u, k = np.meshgrid(np.linspace(0, 1, 13), np.linspace(0, 1, 9))
            x = k * (0.95 - 0.36 * np.sin(math.pi * u) ** 0.7)
            v = ways[i](x) * (1 - u[..., None]) + ways[i + 1](x) * u[..., None] + P(0, 0, 1) * (3.0 * S * np.sin(math.pi * u) * k)[..., None]
            p, f = v.reshape(-1, 3), quads(13, 9)
            f = outward(p, f, np.repeat(XYZ(sg * 70, 240, 760)[None], len(f), 0))
            n, e = normals(p, f), dict(k=k.ravel(), u=u.ravel())
            put(f"skin{i}{s}", p + n * 0.0008, f, grid_uv(13, 9), "wingskin", hold(p), "mantle", n=n, extra=e, keep=True)
            put(f"skinb{i}{s}", p - n * 0.0008, f[:, ::-1], grid_uv(13, 9), "wingskin", hold(p), "mantle", n=-n, extra=e, keep=True)


#        row   half width, middle (z), edge (z)
CAPE = [[186, 42, 668, 652], [198, 56, 678, 658], [214, 72, 686, 665], [240, 88, 690, 672], [280, 97, 691, 676], [330, 104, 690, 677], [390, 112, 692, 678], [450, 121, 697, 680], [520, 132, 705, 684], [600, 144, 715, 690], [690, 157, 727, 697], [780, 169, 739, 703], [860, 179, 750, 709], [946, 188, 761, 714]]
CAPE_HEM = [(-190, 912), (-140, 930), (-70, 940), (0, 943), (70, 940), (140, 930), (190, 912)]


def cape(w):
    NU, NV = 41, 34
    u_, r_ = np.meshgrid(np.linspace(-1, 1, NU), np.concatenate([np.linspace(186, 230, 6), np.linspace(250, 940, NV - 6)]))

    def surface(u, r):
        wd, zm, ze = curve(CAPE, r).T
        deep = 8.5 * smooth(r, 236, 760) + 2.0 * smooth(r, 200, 260)
        fold = np.sin(u * math.pi * 4.1 + 0.5 + 0.35 * np.sin(r * 0.006)) + 0.35 * np.sin(u * math.pi * 7.3 + 2.0)
        return u * wd + 0.35 * deep * np.cos(u * math.pi * 4.1 + 0.5), zm - (zm - ze) * np.abs(u) ** 2.2 + deep * (0.5 + 0.5 * fold) * (1 - 0.35 * u**2), r

    x, z, r = surface(u_.ravel(), r_.ravel())
    v = XYZ(x, r, z)
    f = quads(NU, NV)
    f = outward(v, f, np.repeat(P(0, h.Y(450), h.Z(560))[None], len(f), 0))
    n = normals(v, f)
    e = np.stack([u_.ravel(), r, *n.T, x], 1)
    v, e, f = cut_along(v, e, f, np.interp(e[:, 5], *np.array(CAPE_HEM, float).T) - e[:, 1])
    u, r, n, x = e[:, 0], e[:, 1], unit(e[:, 2:5]), e[:, 5]
    hem, side = np.interp(x, *np.array(CAPE_HEM, float).T) - r, (1 - np.abs(u)) * curve(CAPE, r)[:, 0]
    cols, down = np.linspace(-0.95, 0.95, 5), (236, 330, 430, 530, 630, 730, 830)
    knots = (214, 262, 380, 480, 580, 680, 780)
    names = [rig.chain(f"CoatCape{i}_", [XYZ(*(lambda a, b, c: (a[0], c[0], b[0]))(*surface(np.array([q]), np.array([float(ro)])))) for ro in down], "Bip_C_UpperChest") for i, q in enumerate(cols)]
    q = Weights(rig, len(v))
    d, g_ = np.interp(r, knots, np.arange(7)), np.interp(u, cols, np.arange(5))
    for i in range(5):
        rig.column(names[i], "Bip_C_UpperChest", d, q, np.clip(1 - np.abs(g_ - i), 0, 1))
    ww = q.done()
    wave = lambda q: np.sin(q.u * math.pi * 4.1 + 0.5 + 0.35 * np.sin(q.r * 0.006)) + 0.35 * np.sin(q.u * math.pi * 7.3 + 2.0)

    def paint(q):
        k, on = wave(q), smooth(q.r, 236, 420)
        c = np.repeat(WHITE[None], len(q.u), 0)
        # Folds run out to the top: deep where the cloth goes in, a lit side on every ridge.
        c = mixed(c, WHITE_LOW, 0.95 * smooth(-k - 1.1 * (1 - on), 0.15, 0.22))
        c = mixed(c, WHITE_DEEP, 0.9 * smooth(-k - 1.2 * (1 - on), 0.85, 0.92))
        c = mixed(c, WHITE_LIT, 0.95 * smooth(k - 1.1 * (1 - on), 0.72, 0.8))
        e = np.minimum(q.hem, q.side)
        c = mixed(c, GOLD_LOW, line(e - 13.2, 0.8) * smooth(q.r, 230, 236))
        c = mixed(c, mixed(GOLD, GOLD_LOW, 0.45 * smooth(-k, 0.15, 0.6)), (1 - smooth(e, 6.4, 6.9)) * smooth(q.r, 230, 236))
        c = mixed(c, INK, 0.7 * line(e - 7.1, 0.45))
        return np.where(((np.abs(q.x) < 100) & (q.r > 370) & (q.r < 610))[:, None], crest(c, -q.x, q.r - 490, 168, GOLD, GOLD_LOW), c)

    def lining(q):
        k = -wave(q)
        c = np.repeat(CRIM[None], len(q.u), 0)
        c = mixed(c, CRIM_LOW, 0.95 * smooth(-k, 0.15, 0.22))
        c = mixed(c, CRIM_DEEP, 0.8 * smooth(-k, 0.9, 0.98))
        c = mixed(c, CRIM_LIT, 0.8 * smooth(k, 0.8, 0.88))
        c = mixed(c, CRIM_DEEP, 0.6 * smooth(q.r, 640, 420))
        return mixed(c, CLOTH_LOW, 1 - smooth(np.minimum(q.hem, q.side), 4.5, 5))

    chart("cape", 1200, 1500, paint)
    chart("capeinside", 520, 700, lining)
    uv = np.stack([(u + 1) / 2, (r - 186) / 754], 1)
    extra = dict(u=u, r=r, hem=hem, side=side, x=x)
    put("cape", v, f, uv, "cape", ww, "robe", n=n, extra=extra, keep=True)
    put("capeinside", v - n * (0.0010 + 0.0016 * smooth(np.minimum(hem, side), 0, 4))[:, None], f[:, ::-1], uv, "capeinside", ww, "mantle", n=-n, extra=extra, keep=True)


TIPS = [(0, 33), (15, 13), (31, 30), (49, 27), (68, 23.5), (88, 20.5), (109, 18), (131, 16), (154, 14.5), (180, 17)]  # degrees from the brow, px high


def crown_():
    """The golden crown: a band of dragon's scales, and on it two spread wings that meet behind; every finger of a wing is a point of the crown.
    Between them before the brow stands a pointed shield with the dragon; under it the white stone."""
    path = lambda a: 60 + 13 * (1 - np.cos(np.radians(a))) / 2 * np.ones_like(a)
    at = lambda a, lift, dr=0.0: (lambda q: XYZ(*h.tall(np.atleast_2d(q)).T))(h.scalp(a, path(np.asarray(a, float)) + dr, lift))
    stands = lambda a: np.interp(a, [0, 18, 36, 52, 90, 125, 150, 180], [4.0, 4.6, 10.0, 9.2, 8.6, 11.5, 15.5, 13.0])  # over the locks it holds
    head = lambda p: Weights(rig, len(p)).add("Bip_C_Head", 1.0).done()
    turns = np.linspace(-180, 180, 97)
    prof = [(5.6, -1.0), (6.0, 1.2), (5.2, 2.4), (4.0, 1.6), (3.2, 0.7), (-3.2, 0.7), (-4.0, 1.6), (-5.2, 2.4), (-6.0, 1.2), (-5.6, -1.0)]
    v = np.stack([at(turns, lift + stands(np.abs(turns)), dr) for dr, lift in prof])
    p, f = v.reshape(-1, 3), quads(97, len(prof))

    def band(q):
        u, y = q.uv[:, 0] * 66, (q.uv[:, 1] - 0.5) * 9 * 2.0
        c = gilt(q)
        k = np.floor(y / 3.1)
        x = (u + 0.5 * (k % 2)) % 1 - 0.5
        mid = np.abs(q.uv[:, 1] - 0.5) < 0.095
        c = np.where(mid[:, None], mixed(np.repeat(GOLD_LOW[None], len(u), 0), GOLD, smooth((y / 3.1 - k) - 1.0 + 2.2 * x**2, -0.35, -0.25)), c)
        return mixed(c, GOLD_DEEP, 0.9 * line(np.abs(q.uv[:, 1] - 0.5) - 0.12, 0.014, 0.006))

    chart("band", 1500, 130, band)
    put("crownband", p, outward(p, f, np.repeat(v[4].mean(0)[None], len(f), 0)), grid_uv(97, len(prof)), "band", head(p), "crown", keep=True)
    # The wings and the shield: a sheet round the head, cut to their outline.
    deg = np.linspace(-180, 180, 361)
    a = np.abs(deg)
    ta, th = np.array(TIPS, float).T
    i = np.clip(np.searchsorted(ta, a, "right") - 1, 0, len(ta) - 2)
    u = (a - ta[i]) / (ta[i + 1] - ta[i])
    high = th[i] + (th[i + 1] - th[i]) * u - np.where(i == 0, 0, 0.62 * np.minimum(th[i], th[i + 1]) * np.sin(math.pi * u) ** 0.62)  # skin hangs between the fingers
    high = np.where(a < 13.5, 33 - 17 * (a / 13.5) ** 1.25, high)
    high = np.where((a >= 13.5) & (a < 31), 7.5 + 22.5 * np.clip((a - 13.5) / 17.5, 0, 1) ** 1.9, high)
    y = np.concatenate([np.linspace(0, 6, 3), np.linspace(7.5, 34, 19)])
    A, Y = np.meshgrid(np.arange(361), y)
    foot = at(deg, 0.9 + stands(a), -4.0)
    out = unit((foot - XYZ(0, 60, 606)) * P(1, 0, 1))
    v = foot[A] + S * (P(0, 1, 0) * Y[..., None] + out[A] * (0.10 * Y + 0.004 * Y**2)[..., None])
    p, f = v.reshape(-1, 3), quads(361, len(y))
    f = outward(p, f, np.repeat(XYZ(0, 50, 606)[None], len(f), 0))
    n = normals(p, f)
    g = np.clip((high[A] - Y).ravel(), -9, 9)
    p, e, f = cut_along(p, np.concatenate([n, deg[A].reshape(-1, 1), Y.reshape(-1, 1)], 1), f, g)
    n, d, y = unit(e[:, :3]), e[:, 3], e[:, 4]
    uv = np.stack([d / 360 + 0.5, 1 - y / 36], 1)

    def wings(q):
        d, y = (q.uv[:, 0] - 0.5) * 360, (1 - q.uv[:, 1]) * 36
        a, x = np.abs(d), np.abs(d) * 1.12
        c = np.repeat(GOLD[None], len(a), 0)
        rim = np.interp(d, deg, high) - y
        # Skin between the fingers lies deeper and darker, lit again toward its edge.
        skin = a > 15
        c = np.where(skin[:, None], mixed(np.repeat(GOLD_LOW[None], len(a), 0), GOLD, 0.8 * smooth(4.5 - rim, 0, 0.8)), c)
        for t0, t1 in TIPS[2:]:
            root = 24 + (t0 - 24) * 0.86
            way = [(root * 1.12, 0), ((root + t0) / 2 * 1.12 + 1.2, t1 * 0.5), (t0 * 1.12, t1)]
            c = mixed(c, GOLD_DEEP, 0.95 * pen([(u + 1.4, v) for u, v in way], x, y, 1.7, 0.3) * skin)
            c = mixed(c, GOLD_LIT, 0.95 * pen(way, x, y, 1.5, 0.3) * skin)
        # The shield: a rim, a dark ground, the dragon.
        shield = 33 - 17 * (a / 13.5) ** 1.25 - y
        inner = np.minimum(shield * 0.62, 14.6 - x)
        ground = mixed(np.repeat(GOLD_LOW[None], len(a), 0), GOLD_DEEP, 0.6 * smooth(x, 5, 9))
        ground = crest(ground, d * 1.12, 12.5 - y, 20, GOLD_LIT, GOLD)
        c = np.where((~skin & (inner > 2.4))[:, None], ground, c)
        c = mixed(c, GOLD_LIT, 0.95 * line(inner - 1.2, 0.7, 0.25) * ~skin)
        return mixed(c, GOLD_LIT, 0.8 * (1 - smooth(rim, 0.5, 0.8)))

    chart("wings", 2300, 230, wings)
    back = np.repeat(GOLD_LOW[None], 1, 0)
    chart("wingsin", 64, 64, lambda q: np.repeat(back, len(q.uv), 0))
    put("crownwings", p + n * 0.0006, f, uv, "wings", head(p), "crown", n=n, keep=True)
    put("crownwingsin", p - n * 0.0010, f[:, ::-1], uv, "wingsin", head(p), "crown", n=-n, keep=True)
    q = at(np.array([0.0]), 0.9 + 3.2)[0]
    jewel("crownstone", (0, float(row(q[None])[0]), float(zed(q[None])[0]) - 0.6), 4.6, 6.4, head, 3.2, mat="crown")


def king(w):
    """In place of the creator's fighter."""
    chart_plain("dark", PLATE_LOW * 0.8)
    if BARE:
        outfits.trousers(w, CLOTH, CLOTH_LOW)
        outfits.boots(w, None, PLATE, PLATE_LOW, PLATE_LIT)
        return
    under(w)
    legs(w)
    trunk(w)
    tassets(w)
    belt_(w)
    arms(w)
    pauldrons(w)
    cape(w)


outfits.his_fighter = king
if not BARE:
    outfits.hidden = lambda which, r, t: np.where(t < -0.5, r > 190, True)


def colliders():
    down = lambda a, b, k: [(rig.TPOSE[b] - rig.TPOSE[a]) * t for t in np.linspace(0, 1, k)]
    out = [("Bip_C_UpperChest", [P(0, 0.06, 0.012), P(0, -0.04, 0.012)], 0.115), ("Bip_C_Hips", [P(-0.05, -0.01, 0.0), P(0.05, -0.01, 0.0)], 0.115)]
    for s in "LR":
        out += [(f"Bip_{s}_UpperLeg", down(f"Bip_{s}_UpperLeg", f"Bip_{s}_LowerLeg", 5), 0.092), (f"Bip_{s}_LowerLeg", down(f"Bip_{s}_LowerLeg", f"Bip_{s}_Foot", 5), 0.074)]
    # What the cape lies on: rounds just under it, from the shoulder blades to the hem of the scales.
    for r_, bone in ((250, "UpperChest"), (300, "UpperChest"), (350, "Spine"), (400, "Hips"), (460, "Hips"), (520, "Hips"), (580, "Hips"), (640, "Hips")):
        big = float(np.interp(r_, [250, 640], [46, 60]))
        z_ = float(np.interp(r_, [q[0] for q in CAPE], [q[2] for q in CAPE])) - 5 - big
        out.append((f"Bip_C_{bone}", [XYZ(o_, r_, z_ - abs(o_) * 0.12) - rig.TPOSE[f"Bip_C_{bone}"] for o_ in (-56, 0, 56)], big * S))
    return out


if __name__ == "__main__":
    bv, bw, arm = h.seaside()
    h.face()
    jaw()
    moods()
    years()
    h.hair()
    combed()
    chart("inside", 64, 64, lambda q: np.repeat(h.HAIR_LOW[None], len(q.uv), 0))
    h.collars(bv, bw, arm)
    if not BARE:
        crown_()  # Regal…: what he takes off when he goes out as a plain knight; the game hides these materials
    col = colliders()
    named = lambda n, **k: dict(name=f"King_Painted_{n}", **k)
    cloth_ = lambda n, *q: named(n + "_CLOTH", shade=q, outline=True)
    mats = dict(face=named("Face_SKIN", shade=(0.985, 0.93, 0.91), outline=True), eye=named("Eye_FACE"), flesh=named("Flesh_FACE"), lash=named("Lash_FACE", blend="blend"), white=cloth_("White", 0.80, 0.80, 0.90), crown=cloth_("RegalCrown", 0.80, 0.72, 0.66), robe=cloth_("RegalRobe", 0.80, 0.80, 0.90), mantle=cloth_("RegalMantle", 0.74, 0.64, 0.66),
                cloth=cloth_("Cloth", 0.74, 0.74, 0.80), black=cloth_("Steel", 0.66, 0.67, 0.76), red=cloth_("Crimson", 0.72, 0.62, 0.68), ivory=cloth_("Gold", 0.80, 0.72, 0.66), warm=cloth_("Hide", 0.70, 0.70, 0.76),
                skin=named("Skin_SKIN", shade=h.SHADE["skin"], outline=True), hair=named("HAIR", shade=(0.84, 0.83, 0.89), outline=True), under=named("Under_HAIR", shade=(0.80, 0.80, 0.86)), liner=named("Liner_CLOTH", shade=(0.74, 0.74, 0.80)))
    # One sheet of 4096 for all of him: what is large and quiet gives a little of its room.
    for name, k in dict(cape=0.72, capeinside=0.55, wings=0.9, mail=0.55, glove=0.8, belt=0.8, tails=0.95, tabard=0.85, trousers=0.6, great=0.9, neck=0.8, nape=0.7, greave=0.9, boot=0.9).items():
        if name in h.model.charts:
            q = h.model.charts[name]
            q["w"], q["h"] = int(q["w"] * k), int(q["h"] * k)
    has = lambda pre: any(n.startswith("Sec_" + pre) for n in rig.NAMES)
    # stiffness, gravity, drag, radius, what it lies on
    springs = {k: q for k, q in dict(LongHair=(1.3, 0.12, 0.42, 0.012, [0]), Coat_=(1.4, 0.2, 0.4, 0.012, [2, 3, 4, 5]), CoatCape=(1.5, 0.6, 0.6, 0.03, [0, 1, 2, 3, 4, 5, *range(6, len(col))])).items() if has(k)}
    h.model.write(OUT, "Darius Dragonheart", {k: m for k, m in mats.items() if any(q["material"] == k for q in h.model.parts)}, springs, col)
    print("triangles, unpacked:", sum(len(p["f"]) for p in h.model.parts))
