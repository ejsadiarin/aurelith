"""The king of Caldrath (#276): a Black Knight, the highest rank, of the house Dragonheart. First model.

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
     "top, low = np.array([(-11.6, -9.2), (-5.5, -10.6), (2.5, -12.5), (9.5, -13.0), (17.4, -8.2)]), np.array([(-11.6, -5.7), (-5.5, -7.0), (2.5, -8.9), (9, -10.2), (17.4, -8.0)])"),
    ("4.5 * np.abs(2 * (ang / 7.3 % 1) - 1) ** 1.4 * smooth(ang, 66, 50) - 1.5", "1.6 * np.abs(2 * (ang / 5.1 % 1) - 1) ** 1.4 * smooth(ang, 66, 50) - 1.0"),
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
broad = lambda r: float(np.interp(r, [170, 190, 208, 260, 330, 380, 440, 480], [1, 1.04, 1.075, 1.075, 1.09, 1.07, 1.02, 1]))
h.TRUNK = [[r, w * broad(r), f - 2.5 * float(np.interp(r, [190, 240, 300, 400], [0, 1, 0.6, 0])), b + 2 * float(np.interp(r, [190, 240, 320], [0, 1, 0]))] for r, w, f, b in h.TRUNK]
h.TRUNK_OWN = [[r, w * broad(r), f, b] for r, w, f, b in h.TRUNK_OWN]
# A square jaw, a broad chin.
h.FACEW = [[r, w + float(np.interp(r, [108, 124, 136, 146, 155, 162, 166.4], [0, 0.6, 1.9, 3.6, 3.9, 3.0, 1.0]))] for r, w in h.FACEW]
h.EYE = (20.6, 110.8)

h.SKIN, h.SKIN_LOW, h.NECK, h.ROSE = RGB(0xF8E2D1, 0xDDB2A0, 0xCE9C8C, 0xC79184)
h.HAIR, h.HAIR_LIT, h.HAIR_LOW, h.GLOSS, h.STRAND, h.UNDER = RGB(0xEAE8EA, 0xFAF9F9, 0xBDBAC4, 0xFFFFFF, 0x76717E, 0xA5A1AC)

# ---------------------------------------------------------------- his colours

PLATE, PLATE_LIT, PLATE_LOW, SHEEN, WORN, WARM = RGB(0x34353F, 0x5A5D6C, 0x1B1B23, 0x8A90A4, 0xAEB1BE, 0x46343A)
IVORY, IVORY_LIT, IVORY_LOW, IVORY_DEEP = RGB(0xEBE2D0, 0xFBF6EA, 0xC2B09A, 0x8C7867)
CLOTH, CLOTH_LIT, CLOTH_LOW = RGB(0x24232B, 0x393843, 0x15141B)
CRIM, CRIM_LIT, CRIM_LOW, CRIM_DEEP = RGB(0x86192C, 0xA52C3D, 0x5C0F20, 0x3A0915)
INK = h.INK

# ---------------------------------------------------------------- hair: swept back from the brow, to the shoulders

h.LOCKS.clear()
at_ = h.at_
for k_, o_ in enumerate((-33, -17, 0.5, 18, 34)):
    d_, e_ = (abs(o_) / 34) ** 2, 6 * math.sin(k_ * 2.4 + 1)
    j_ = 1.8 * (k_ % 2)  # every second lock lies on its neighbours, or they cut through one another
    at_(f"up{k_}", 16.5, (o_ * 0.97, 63 + 6 * d_, 552 + 8 * d_), (o_ * 1.03, 53 + 7 * d_, 547.5 + 11 * d_), (o_ * 1.1, 39 + 11 * d_, 557 + 11 * d_), (o_ * 1.14, 28 + 14 * d_ - j_, 582 + 4 * d_), (o_ * 1.16, 26.5 + 16 * d_ - j_, 612), (o_ * 1.17, 36 + 15 * d_ - j_, 641 + j_),
        (o_ * 1.16, 60 + 10 * d_, 662 - 4 * d_ + j_), (o_ * 1.12, 95, 667 - 5 * d_ + j_), (o_ * 1.08, 130, 664 - 5 * d_ + j_), (o_ * 1.04, 165 + e_ * 0.5, 667 - 4 * d_), (o_ * 1.02 + e_ * 0.4, 203 + e_, 683 - 3 * d_), peak=0.5)
for sg, k_ in ((1, "L"), (-1, "R")):
    e_ = 3 * sg
    at_("tma" + k_, 13, (sg * 41, 82, 566), (sg * 47, 66, 562.5), (sg * 53, 56, 575), (sg * 57, 56, 597), (sg * 59, 68, 621), (sg * 57, 92, 640), (sg * 53, 122, 648), (sg * 49, 155, 654), (sg * 52, 198 + e_, 674), peak=0.5)
    at_("tmb" + k_, 12, (sg * 46.5, 93, 579), (sg * 52, 79, 580), (sg * 57, 73, 596), (sg * 60, 80, 616), (sg * 60, 99, 632), (sg * 55, 126, 641), (sg * 49, 154, 647), (sg * 56, 190 - e_, 664), peak=0.5)
    at_("tmc" + k_, 9, (sg * 49, 101, 600), (sg * 55, 92, 607), (sg * 58, 97, 622), (sg * 55, 117, 633), (sg * 48, 142, 640), (sg * 44, 176 + e_, 657), peak=0.5)
    at_("tme" + k_, 11.5, (sg * 29, 68, 554), (sg * 39.5, 73, 558.5), (sg * 47, 82, 569), (sg * 52.5, 88, 586), (sg * 56.5, 93, 605), (sg * 57, 106, 626), (sg * 51, 134, 642), (sg * 47, 168 - e_, 655), peak=0.45)  # along the hairline of the temple
    at_("back0" + k_, 15, (sg * 14, 70, 655), (sg * 18, 100, 661), (sg * 20, 135, 659), (sg * 21, 170, 664), (sg * 25, 212 + e_, 684), peak=0.5)
    at_("back1" + k_, 14, (sg * 34, 76, 648), (sg * 38, 105, 652), (sg * 38, 138, 651), (sg * 37, 172, 660), (sg * 42, 205 - e_, 680), peak=0.5)
for sg, k_ in ((1, "L"), (-1, "R")):  # before the ear, down into the beard
    at_("burn" + k_, 8, (sg * 46, 80, 573), (sg * 49, 90, 581), (sg * 49, 102, 587), (sg * 46.5, 115, 593), (sg * 42.5, 130, 598), peak=0.45)
h.FRINGE = [[(-60, 40), (60, 40), (50, 88), (41, 79), (25, 69), (0, 67), (-25, 69), (-41, 79), (-50, 88)]]
h.SIDES = [h.outline(k)[1] for k in ("tmbL",)]


def swing_hair():
    """Below the ears his hair hangs on three chains; above it goes with the head."""
    marks = (138, 162, 186, 206)
    names = [rig.chain(f"LongHair_{n}_", [XYZ(o, r, z) for r, z in zip(marks, (652, 657, 668, 680))], "Bip_C_Head") for n, o in (("L", 38), ("M", 0), ("R", -38))]
    for p in h.model.parts:
        if not p["name"].startswith("lock_") or p["name"].startswith("lock_burn"):
            continue
        v = p["v"]
        r, o = row(v), off(v)
        w = Weights(rig, len(v))
        g, d = np.interp(o, [-38, 0, 38], [2, 1, 0]), np.interp(r, [120, 148, 174, 196], np.arange(4))
        for i in range(3):
            rig.column(names[i], "Bip_C_Head", d, w, np.clip(1 - np.abs(g - i), 0, 1))
        p["w"] = w.done()


# ---------------------------------------------------------------- beard, the years in his face


def beard():
    """A short white beard: the face's own skin raised and cut to an outline, so it goes along with every expression; tufts along the jaw end it."""
    face = next(p for p in h.model.parts if p["name"] == "face")
    v, f, m = face["v"], face["f"], face["morph"]
    o, r, z = off(v), row(v), zed(v)
    a = np.abs(o)
    # From before: cheek line, moustache, the bare lip. From the side: up to the ear.
    top = np.interp(a, [0, 7, 11.5, 15, 17, 21, 26, 31, 35.5, 40, 44], [151.4, 152.0, 150.6, 148.4, 147, 143.5, 142, 139, 131, 116, 103])
    chin = r - top
    tash = inside([(0, 138.6), (6, 139.2), (13, 142.5), (18.5, 149), (20.5, 156), (15.8, 155), (13.4, 149.6), (8, 145.9), (2.2, 145.2), (0, 145.8), (-2.2, 145.2), (-8, 145.9), (-13.4, 149.6), (-15.8, 155), (-20.5, 156), (-18.5, 149), (-13, 142.5), (-6, 139.2)], o, r)
    g = np.maximum(chin, np.where(z < 580, tash, -9))
    g = np.clip(np.where(z > 612, -9, g), -9, 9)
    n = calm(v, f, 6)
    ext = np.concatenate([g[:, None], n, m.transpose(1, 0, 2).reshape(len(v), -1)], 1)
    v2, e, f2 = cut_along(v, ext, f, g)
    g2, n2, m2 = e[:, 0], unit(e[:, 1:4]), e[:, 4:].reshape(len(v2), len(m), 3).transpose(1, 0, 2)
    low = smooth(row(v2), 146, 162)
    v2 = v2 + n2 * ((0.25 + (1.3 + 1.6 * low) * smooth(g2, 0, 4.5)) * S)[:, None] + P(0, -1, 0) * (1.8 * S * smooth(row(v2), 157, 165))[:, None]
    head = lambda k: Weights(rig, k).add("Bip_C_Head", 1.0).done()

    def paint(q):
        a, r, z = np.abs(off(q.p)), row(q.p), zed(q.p)
        side = smooth(z, 572, 582)
        c = np.repeat(h.HAIR[None], len(a), 0)
        # Broad strokes that run down and back with the jaw, never a comb.
        x = np.where(side > 0.5, (z - 560) * 0.9 + (r - 130) * 0.45, a * 1.0 + (r - 150) * 0.28)
        k = np.sin(x * 0.72) + 0.5 * np.sin(x * 1.63 + 1.1)
        c = mixed(c, h.HAIR_LOW, 0.5 * smooth(k, 1.1, 1.2) * (1 - 0.6 * side) * smooth(q.g, 1.2, 4))
        c = mixed(c, h.HAIR_LIT, 0.9 * smooth(-k, 0.8, 0.95))
        c = mixed(c, h.HAIR_LOW, 0.8 * smooth(r, 163, 165.5))
        c = mixed(c, h.HAIR_LOW, 0.8 * pen([(-8, 146.4), (0, 146.2), (8, 146.4)], off(q.p), r, 0.7, 0.4))
        return mixed(c, h.STRAND, 0.75 * (1 - smooth(q.g, 0.12, 0.5)))

    chart("beard", 760, 620, paint)
    uv = np.stack([np.clip(0.5 + (off(v2) + np.sign(off(v2)) * 0.8 * np.maximum(zed(v2) - 574, 0)) / 160, 0, 1), np.clip((row(v2) - 98) / 74, 0, 1)], 1)
    put("beard", v2, f2, uv, "beard", head(len(v2)), "beard", n=unit(n2 * 0.5 + unit(v2 - XYZ(0, 118, 612)) * 0.5), morph=m2, extra=dict(g=g2), keep=True)
    # Tufts: they hide the jaw's open edge and give the beard its points.
    chart("tuft", 90, 200, lambda q: mixed(mixed(np.repeat(h.HAIR[None], len(q.uv), 0), h.HAIR_LOW, 0.55 * smooth(q.uv[:, 1], 0.72, 0.8) * line(q.uv[:, 0] - 0.35, 0.09, 0.03)), h.STRAND, 0.45 * smooth(q.uv[:, 1], 0.95, 1)))
    rows_ = [(0, 164, 558.6, 7.5, 176, 563), (7, 163.5, 559.5, 7.0, 173, 565), (13.5, 161, 563, 6.6, 169, 570), (19.5, 157, 569, 6.2, 164.5, 577), (25, 152, 577, 6.0, 159.5, 586), (30, 146, 586, 5.6, 153, 594), (34.5, 137, 594, 5.0, 145, 601)]
    v_far = np.stack([off(v), row(v), zed(v)], 1)
    for i, (o0, r0, z0, wd, r1, z1) in enumerate(rows_):
        for sg in (1, -1) if o0 else (1,):
            b = [(sg * o0, r0 - 5, z0 + 1.5, wd * 0.5, 0.9), (sg * o0, r0, z0 - 0.6, wd, 1.9), (sg * (o0 * 0.97), (r0 + r1) / 2 + 1, (z0 + z1) / 2 - 0.6, wd * 0.8, 1.6), (sg * (o0 * 0.9), r1, z1, 0.3, 0.3)]
            t, ft, ut, _ = tress(XYZ, b, (0, 118, 612), 8, 9)
            d = ((np.stack([off(t), row(t), zed(t)], 1)[:, None] - v_far[None]) ** 2).sum(-1)
            put(f"tuft{i}{'L' if sg > 0 else 'R'}", t, ft, ut, "tuft", head(len(t)), "beard", n=unit(normals(t, ft) * 0.15 + unit(t - XYZ(0, 118, 612)) * 0.85), morph=m[:, d.argmin(1)], keep=True)


def years():
    """A few drawn lines: brow, the eyes' corners, the cheek. Two shades at most, or he looks ill."""
    was = h.model.charts["face"]["paint"]

    def paint(q):
        c = was(q)
        o, r = off(q.p), row(q.p)
        a = np.abs(o)
        ex, er = a - h.EYE[0], r - h.EYE[1]
        soft, dark = RGB(0xD79F8E, 0xA8695C)
        c = mixed(c, soft, 0.75 * pen([(-13, 88.4), (0, 87.2), (12, 88.6)], o, r, 0.34, 0.25))
        c = mixed(c, soft, 0.55 * pen([(-9, 81.6), (1, 80.7), (10, 81.8)], o, r, 0.28, 0.25))
        c = mixed(c, dark, 0.7 * pen([(3.0, 99.5), (3.7, 102.5), (3.2, 105.5)], a, r, 0.3, 0.2))  # between the brows
        c = mixed(c, soft, 0.9 * pen([(-7, 6.6), (0, 8.2), (8.5, 6.6)], ex, er, 0.34, 0.25))  # under the eye
        for y0, y1 in ((0.6, -0.9), (2.6, 2.8), (4.4, 6.0)):
            c = mixed(c, soft, 0.85 * pen([(14.8, y0), (16.6, (y0 + y1) / 2), (18.2, y1)], ex, er, 0.28, 0.2))
        c = mixed(c, dark, 0.45 * pen([(7.2, 132.5), (11.5, 136.5), (15.2, 143)], a, r, 0.34, 0.25))  # from the nose to the beard
        # The cheek is flatter: one shade under its bone.
        return mixed(c, h.SKIN_LOW, 0.32 * smooth(inside([(38, 121), (31, 127), (25, 137), (27, 144), (34, 136), (41, 124)], a, r), -0.5, 0.5))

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
        c = mixed(c, WORN, 1 - smooth(edge, rim - 0.25, rim + 0.25))
    return c


def ivory(q, t=None):
    """Horn and bone: warm white, a shaded underside, old rings toward its root (`t`: 0 root, 1 tip)."""
    c = np.repeat(IVORY[None], len(q.p), 0)
    c = mixed(c, IVORY_LIT, 0.9 * smooth(q.n[:, 1] - 0.3 * q.n[:, 2], 0.42, 0.5))
    c = mixed(c, IVORY_LOW, 0.85 * smooth(-q.n[:, 1] + 0.2 * q.n[:, 2], 0.18, 0.28))
    if t is not None:
        c = mixed(c, IVORY_DEEP, 0.75 * (1 - smooth(t, 0.04, 0.2)))
        c = mixed(c, IVORY_DEEP, 0.6 * line((t * 11) % 1 - 0.5, 0.07, 0.04) * (1 - smooth(t, 0.22, 0.3)))
    return c


CREST = [[np.array(r, float) for r in shape] for shape in json.load(open(os.path.join(HERE, "..", "blender", "world", "crest.json")))]


def crest(c, x, y, tall, tone=IVORY, low=IVORY_LOW):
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


def horn(name, pts, w, mat="ivory", nu=12, nv=22, flat=0.85):
    """A horn along points (metres, radius px): round, a little flat, to a sharp tip."""
    q = np.array([[*p, r] for p, r in pts], float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[:, :3], axis=0), axis=1))])
    t = np.linspace(0, 1, nv)
    c = curve(np.concatenate([s[:, None], q], 1), t * s[-1])
    p, r = c[:, :3], np.maximum(c[:, 3], 0.05) * S
    T = unit(np.gradient(p, axis=0))
    side = np.zeros_like(T)
    side[0] = unit(np.cross(T[0], P(0.3, 0.2, 1.0)))
    for i in range(1, nv):  # carried along the bend, or it would flip where the horn straightens
        side[i] = unit(side[i - 1] - T[i] * (side[i - 1] @ T[i]))
    up = np.cross(side, T)
    a = np.linspace(0, math.tau, nu + 1)
    v = (p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * side[:, None] * flat + np.sin(a)[None, :, None] * up[:, None])).reshape(-1, 3)
    f = quads(nu + 1, nv)
    f = outward(v, f, np.repeat(p, nu + 1, 0)[f].mean(1))
    put(name, v, f, grid_uv(nu + 1, nv), "horn", w(v), mat, n=normals(v, f), extra=dict(t=np.repeat(t, nu + 1)), keep=True)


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
    chart("bone", 48, 96, lambda q: mixed(mixed(np.repeat(IVORY[None], len(q.p), 0), IVORY_LIT, 0.8 * smooth(q.n[:, 1], 0.45, 0.55)), IVORY_LOW, 0.8 * smooth(-q.n[:, 1], 0.0, 0.1)))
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
    shape = outfits.boots(w, None, PLATE, PLATE_LOW, PLATE_LIT)
    was_n = None

    def sabaton(q):
        y = np.interp(q.fr, [744, 895, 912, 938, 960, 987], [738, 884, 902, 928, 950, 968])
        z = 635 + (q.fz - 629) / 1.15
        c = steel(q, None, 2.0, 0.7)
        s = z + (y - 925) * 0.55 - 0.012 * q.fx**2  # four lames over the instep, a plain cap before them
        on = (y > 898) & (y < 963)
        for at__ in (572, 588, 604, 620):
            c = mixed(c, PLATE_LOW, 0.8 * smooth(s - at__, 0.2, 0.6) * (1 - smooth(s - at__, 3.0, 4.5)) * on)
            c = mixed(c, WORN, 0.85 * line(s - at__ + 0.5, 0.75, 0.3) * on)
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
        c = mixed(c, WORN, 0.95 * line(q.fx, 0.75, 0.3) * fr * (e > 3))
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
        c = np.where((fr > 0.5)[:, None], crest(c, o, r - 247, 66), c)
        # Two ribs of ivory inlaid under the chest, as a wing is drawn.
        for pts, wd in (([(7, 300), (32, 293), (66, 268)], 1.1), ([(7, 310), (30, 305), (62, 285)], 0.8)):
            c = mixed(c, PLATE_LOW, 0.9 * fr * pen(pts, a, r, wd + 0.8, 0.3))
            c = mixed(c, IVORY_LOW, fr * pen(pts, a, r, wd, 0.25))
        return mixed(c, PLATE_LOW, 0.9 * line(q.g - 3.4, 0.6))

    flat, g = unrolled(w, np.clip(g, -12, 12))
    plate_shell(flat, "breast", g, 7.0, (2300, 640), breast, 90, "black", pipe=1.9, roll="bone", only=lambda c: np.abs(off(c)).mean() < 66)
    w.v = keep_v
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
    for turn_ in range(5):
        off_ = np.zeros_like(p)
        for i in np.nonzero(far >= 1.2)[0]:
            q = ((b["v"] - p[i]) ** 2).sum(1).argmin()
            d = (p[i] - b["v"][q]) @ b["n"][q] / S
            lies = 1.6 if far[i] > 2.01 else 3.6
            off_[i] = b["n"][q] * max(lies - d, 0) * S
        if turn_ < 4:  # what one point is lifted its neighbours are too: no dents
            g = off_.reshape(len(ks), 65, 3)
            for _ in range(6):
                g[:, :-1] = (np.roll(g[:, :-1], 1, 1) + 2 * g[:, :-1] + np.roll(g[:, :-1], -1, 1)) / 4
                g[5:-1] = (g[4:-2] + 2 * g[5:-1] + g[6:]) / 4
                g[:, -1] = g[:, 0]
        p = p + off_
    f = outward(p, f, np.repeat(XYZ(0, 215, 613)[None], len(f), 0))
    n = normals(p, f)

    def neck(q):
        c = steel(q, None, 7.0, 1.0)
        for e, m in ((q.k * 21, 1), ((2.0 - q.k) * 26, 1)):
            c = mixed(c, PLATE_LOW, 0.9 * line(e - 4.2, 0.6))
            c = mixed(c, mixed(IVORY, IVORY_LOW, 0.7 * smooth(np.abs(q.n[:, 0]), 0.8, 0.85)), 1 - smooth(e, 3.2, 3.6))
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
    outfits.belt(w, hold, CLOTH, CLOTH_LOW, CLOTH_LIT, IVORY_DEEP, buckle=False, wide=1.15)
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
        rimmed = mixed(mixed(IVORY, IVORY_LIT, smooth(-(x * 0.4 + y), 5, 8)), IVORY_LOW, smooth(x * 0.4 + y, 7, 10))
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
    outfits.tails(w, CLOTH, CLOTH_LOW, CLOTH_LIT, IVORY, IVORY_LOW, hem=640, longer=lambda k: 26 * smooth(k, 0.25, 1.0) - 14 * np.exp(-k / 0.08), inside=CRIM_LOW, amp=1.2, mat="black", border=6.2, paint_more=scales_)

    def cloth(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = np.repeat(CRIM[None], len(x), 0)
        c = cut_folds(c, x * 30, y * 260, [[(-16, 0), (-9, 0), (-11, 120), (-14, 260), (-19, 260), (-17, 120)], [(9, 0), (15, 0), (17, 130), (16, 260), (11, 260), (12, 130)]], CRIM_LOW, 0.9)
        c = cut_folds(c, x * 30, y * 260, [[(-7, 20), (-3, 20), (-4, 160), (-6, 240)], [(3, 90), (7, 90), (8, 260), (4, 260)]], CRIM_LIT, 0.7)
        c = mixed(c, CRIM_DEEP, 0.9 * (1 - smooth(y, 0.05, 0.08)))
        c = crest(c, x * 21, (y - 0.60) * 300, 34)
        e = np.minimum((1 - np.abs(x)) * 21, (1 - y) * 300 - 9 * np.abs(x))
        c = mixed(c, INK, 0.7 * line(e - 3.6, 0.35))
        return mixed(c, IVORY, 1 - smooth(e, 3.0, 3.3))

    outfits.banner(w, "tabard", [(0, 412, 538), (0, 430, 535), (0, 465, 529), (0, 520, 529), (0, 590, 532), (0, 660, 536), (0, 712, 540)], (19, 21, 22, 23, 24, 25), (452, 690), "Bip_C_Hips", "Coat_Q_", cloth, "red", size=(320, 1300))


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
        return mixed(c, IVORY, line(t - 1.80, 0.018, 0.004) * (np.abs(a - math.pi) > 0.6))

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
        # The back of the hand: one plate, lames on the fingers are drawn on the glove.
        nx = calm(w.v, w.b["f"], 8)[:, 0] * -sg
        t = np.where(w.o * sg > 0, w.t, -1.0)
        g = np.where(t > 0, np.minimum(np.minimum(t - 1.92, 2.36 - t) * 109, (nx - 0.30) * 13), -12)
        plate_shell(w, "hand" + s, np.clip(g, -12, 12), 2.8, (200, 200), lambda q: steel(q, None, 13.0, 0.8), 12, "black", pipe=0.8)
    chart("cop", 220, 220, lambda q: steel(q, q.e, 10.0, rim=1.3))


def pauldrons(w):
    """Over each shoulder one great plate and two lames; out of it grow the dragon's horns."""
    j = rig.POSED
    chart("horn", 260, 420, lambda q: ivory(q, q.t))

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
        return mixed(c, mixed(IVORY, IVORY_LOW, 0.8 * smooth(-q.n[:, 1], -0.05, 0.05)), 1 - smooth(rim, 2.5, 2.9))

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
        for i, pts in enumerate(([(112, 190, 626, 11), (128, 176, 627, 9.5), (148, 161, 631, 7.4), (165, 141, 638, 4.6), (175, 118, 648, 0.2)],
                                 [(108, 188, 650, 8), (120, 176, 656, 6.8), (135, 163, 664, 5), (146, 148, 674, 3), (152, 132, 684, 0.2)],
                                 [(116, 194, 604, 7), (129, 184, 600, 5.8), (143, 173, 598, 4.2), (153, 160, 599, 2.4), (159, 146, 602, 0.2)])):
            horn(f"horn{i}{s}", [(XYZ(sg * a, r, z), rr) for a, r, z, rr in pts], hold)


#        row   half width, middle (z), edge (z)
CAPE = [[186, 40, 668, 652], [198, 52, 678, 660], [214, 66, 686, 668], [240, 78, 690, 676], [280, 84, 690, 680], [330, 88, 688, 680], [390, 94, 690, 680], [450, 102, 694, 682], [520, 112, 701, 686], [600, 122, 710, 692], [690, 133, 721, 699], [780, 143, 731, 705], [860, 151, 740, 710], [946, 158, 749, 714]]
CAPE_HEM = [(-160, 916), (-120, 930), (-60, 938), (0, 940), (60, 938), (120, 930), (160, 916)]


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
        c = np.repeat(CLOTH[None], len(q.u), 0)
        # Folds run out to the top: deep where the cloth goes in, a lit side on every ridge.
        c = mixed(c, CLOTH_LOW, 0.95 * smooth(-k - 1.1 * (1 - on), 0.15, 0.22))
        c = mixed(c, CLOTH_LOW * 0.7, 0.9 * smooth(-k - 1.2 * (1 - on), 0.85, 0.92))
        c = mixed(c, CLOTH_LIT, 0.95 * smooth(k - 1.1 * (1 - on), 0.72, 0.8))
        e = np.minimum(q.hem, q.side)
        c = mixed(c, IVORY_LOW, line(e - 13.2, 0.8) * smooth(q.r, 230, 236))
        c = mixed(c, mixed(IVORY, IVORY_LOW, 0.45 * smooth(-k, 0.15, 0.6)), (1 - smooth(e, 6.4, 6.9)) * smooth(q.r, 230, 236))
        c = mixed(c, INK, 0.7 * line(e - 7.1, 0.45))
        return np.where(((np.abs(q.x) < 60) & (q.r > 380) & (q.r < 640))[:, None], crest(c, -q.x, q.r - 505, 118, IVORY * 0.93, IVORY_LOW), c)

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
    put("cape", v, f, uv, "cape", ww, "black", n=n, extra=extra, keep=True)
    put("capeinside", v - n * (0.0010 + 0.0016 * smooth(np.minimum(hem, side), 0, 4))[:, None], f[:, ::-1], uv, "capeinside", ww, "red", n=-n, extra=extra, keep=True)


def crown_():
    """A slim band and seven horns of ivory, the tallest over the temples, all leaning back."""
    turns = np.linspace(-180, 180, 73)
    path = lambda a: 62.5 + 12 * (1 - np.cos(np.radians(a))) / 2 * np.ones_like(a)
    at = lambda a, lift, dr=0.0: (lambda q: XYZ(*h.tall(np.atleast_2d(q)).T))(h.scalp(a, path(np.asarray(a, float)) + dr, lift))
    stands = lambda a: np.interp(a, [0, 18, 55, 90, 125, 180], [1.6, 1.8, 4.8, 6.4, 9.6, 8.8])  # over the locks it holds
    head = lambda p: Weights(rig, len(p)).add("Bip_C_Head", 1.0).done()
    prof = [(3.4, 1.5), (3.6, 3.4), (0, 4.6), (-3.6, 3.4), (-3.4, 1.5)]
    v = np.stack([at(turns, lift + stands(np.abs(turns)), dr) for dr, lift in prof])
    p, f = v.reshape(-1, 3), quads(73, len(prof))
    cen = np.repeat(v[2].mean(0)[None], len(f), 0)
    chart("band", 700, 60, lambda q: mixed(mixed(steel(q, None, 3.0), WORN, np.maximum(line(q.uv[:, 1] - 0.27, 0.05, 0.02), line(q.uv[:, 1] - 0.73, 0.05, 0.02))), CRIM_LIT, 0.0))
    put("crownband", p, outward(p, f, cen), grid_uv(73, len(prof)), "band", head(p), "black", keep=True)
    for i, (a, tall, wide) in enumerate(((0, 25, 4.2), (24, 19, 3.6), (-24, 19, 3.6), (50, 35, 5.0), (-50, 35, 5.0), (80, 24, 4.0), (-80, 24, 4.0))):
        b = at(np.array([float(a)]), 1.6 + float(stands(abs(a))))[0]
        out = unit((b - XYZ(0, 60, 602)) * P(1, 0, 1))
        way = lambda t: b + S * (out * (tall * (0.30 * t - 0.12 * t * t)) + P(0, 1, 0) * tall * (t - 0.10 * t * t) + P(0, 0, 1) * tall * 0.62 * t**2)
        horn(f"crownhorn{i}", [(way(t), wide * k) for t, k in ((-0.08, 0.8), (0.12, 1.0), (0.45, 0.78), (0.75, 0.46), (1.0, 0.04))], head, nv=14, nu=10)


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
    years()
    beard()
    h.hair()
    swing_hair()
    chart("inside", 64, 64, lambda q: np.repeat(h.HAIR_LOW[None], len(q.uv), 0))
    h.collars(bv, bw, arm)
    if not BARE:
        crown_()
    col = colliders()
    named = lambda n, **k: dict(name=f"King_Painted_{n}", **k)
    cloth_ = lambda n, *q: named(n + "_CLOTH", shade=q, outline=True)
    mats = dict(face=named("Face_SKIN", shade=(0.985, 0.93, 0.91), outline=True), eye=named("Eye_FACE"), flesh=named("Flesh_FACE"), lash=named("Lash_FACE", blend="blend"), beard=named("Beard_HAIR", shade=(0.86, 0.85, 0.90), outline=True),
                cloth=cloth_("Cloth", 0.74, 0.74, 0.80), black=cloth_("Steel", 0.66, 0.67, 0.76), red=cloth_("Crimson", 0.72, 0.62, 0.68), ivory=cloth_("Ivory", 0.80, 0.76, 0.80), warm=cloth_("Hide", 0.70, 0.70, 0.76),
                skin=named("Skin_SKIN", shade=h.SHADE["skin"], outline=True), hair=named("HAIR", shade=(0.84, 0.83, 0.89), outline=True), under=named("Under_HAIR", shade=(0.80, 0.80, 0.86)), liner=named("Liner_CLOTH", shade=(0.74, 0.74, 0.80)))
    # One sheet of 4096 for all of him: what is large and quiet gives a little of its room.
    for name, k in dict(cape=0.8, capeinside=0.7, mail=0.62, glove=0.8, belt=0.8, tails=0.95, tabard=0.85, trousers=0.6, great=0.9, neck=0.8, nape=0.7, greave=0.9, boot=0.9).items():
        if name in h.model.charts:
            q = h.model.charts[name]
            q["w"], q["h"] = int(q["w"] * k), int(q["h"] * k)
    has = lambda pre: any(n.startswith("Sec_" + pre) for n in rig.NAMES)
    # stiffness, gravity, drag, radius, what it lies on
    springs = {k: q for k, q in dict(LongHair=(1.3, 0.12, 0.42, 0.012, [0]), Coat_=(1.4, 0.2, 0.4, 0.012, [2, 3, 4, 5]), CoatCape=(1.5, 0.6, 0.6, 0.03, [0, 1, 2, 3, 4, 5, *range(6, len(col))])).items() if has(k)}
    h.model.write(OUT, "The King of Caldrath", {k: m for k, m in mats.items() if any(q["material"] == k for q in h.model.parts)}, springs, col)
    print("triangles, unpacked:", sum(len(p["f"]) for p in h.model.parts))
