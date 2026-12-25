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

from kit import RGB, ARM, Base, Model, P, Rig, Weights, at, bare_body, blur, calm, curve, cut_along, extent, finer, grid_uv, inside, into_stance, line, mixed, near, normals, outward, pen, quads, sample, smooth, to_line, unit

OUT = sys.argv[2]
SOLE, TALL, CZ = 1004.0, 1.96, 610.0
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
HAIR, HAIR_LIT, HAIR_LOW, GLOSS, STRAND = RGB(0x22242F, 0x2C2F3B, 0x181921, 0x474B5E, 0x08080E)

# ---------------------------------------------------------------- measured
#        row   half width, front, back: the trunk
TRUNK = [[140, 22.3, 590, 638], [160, 22.3, 589, 637], [170, 22.8, 588, 638], [178, 27, 585, 642], [185, 42, 581, 648], [191, 62, 578, 654], [199, 86, 574, 660], [208, 94, 569, 664], [222, 92, 561.5, 668], [240, 87.5, 552.5, 670.5], [258, 83, 546.5, 669.5], [272, 80, 544.5, 666.5], [285, 78, 544.5, 662], [296, 76, 546, 657.5], [312, 71.5, 547.5, 651.5], [330, 66.5, 548.5, 646], [345, 62.8, 549, 643.5], [358, 62.6, 549.5, 643], [371, 64.2, 549.5, 644.5], [387, 66.5, 549, 647.5], [402, 69.5, 547.5, 651], [418, 73.5, 545, 655], [434, 77.5, 543, 658], [450, 80.5, 542, 659.5], [468, 83, 541.5, 659.5], [488, 86, 544.5, 656.5], [508, 88, 549, 651]]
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
SHELL = [[29.6, 0.5, 594, 597], [30.4, 10, 584, 607], [32.4, 20, 575, 617.5], [36.5, 32, 566, 628.5], [43.5, 43, 557, 640], [52.5, 50, 549.6, 649], [62, 53.6, 544.4, 654.6], [76, 56.6, 539, 659.6], [88, 57.4, 536.8, 661], [98, 56, 536.4, 660.4], [108, 52, 537, 657.4], [118, 46.5, 539, 654], [128, 41, 545, 650.4], [138, 36.5, 555, 646.4], [148, 32, 568, 642.6], [158, 28.6, 580, 640], [168, 26.5, 588, 639]]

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
rig = Rig(base, posed, 1.0 * TALL / 1.96, curl=0.16, head=HEAD, splay=SPLAY, thumb=-0.25)
model = Model(rig)
put, chart = model.put, model.chart
BONES = rig.BONES
SHADE = dict(cloth=(0.77, 0.77, 0.76), skin=(0.95, 0.80, 0.77), hair=(0.82, 0.82, 0.84))


def body():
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
        v[:, 1:] += ((cc + d * want) - v[:, 1:]) * k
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
    round_ = (smooth(r, 300, 335) * (1 - smooth(r, 420, 455)) + (1 - smooth(r, 172, 182))) * trunk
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
    ro_ = smooth(r, 512, 560) * (trunk & (r > 470))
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
    for step in range(24):  # smoothed without shrinking
        q = np.zeros_like(m)
        np.add.at(q, e[:, 0], m[e[:, 1]])
        np.add.at(q, e[:, 1], m[e[:, 0]])
        m = m + (q / np.maximum(deg, 1) - m) * soft * (1.0 if step % 2 == 0 else -1.04)
    v = m[i]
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


def throat_(q):
    """The neck: light behind, the jaw's shade before it with one clean slanting edge, one thin line for the muscle."""
    r, z, o = row(q.p), zed(q.p), off(q.p)
    c = mixed(np.repeat(SKIN[None], len(r), 0), NECK, smooth(np.interp(r, [126, 138, 150, 172, 185], [618, 611, 604, 588, 580]) - z, -0.4, 0.4))
    return mixed(c, NECK * 0.8, 0.8 * line(z - (618 - (r - 138) * 0.55), 0.3) * smooth(np.abs(o), 8, 14))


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
    flesh = mixed(SKIN, NECK, smooth(r, 176, 172) * 0.0)
    jaw = r - (155 + 0.40 * np.abs(a - 2)) - np.where(o > 0, 0, 0)
    neck = mixed(mixed(SKIN, NECK, 0.12), NECK, smooth(np.interp(r, [138, 150, 172, 185], [613, 607, 593, 588]) - z, -0.5, 0.5))
    neck = mixed(neck, NECK * 0.82, 0.8 * line(z - (616 - (r - 140) * 0.5), 0.35) * smooth(np.abs(q.n[:, 0]), 0.4, 0.8))
    hand = mixed(np.repeat(SKIN[None], len(r), 0), SKIN_LOW, 0.5 * smooth(q.n[:, 1], 0.05, -0.45))
    hand = mixed(hand, SKIN_LOW, 0.75 * (1 - smooth(t, 1.93, 1.99)))  # the cuff's shade
    bare = (t > 1.72) | (r < 186) & (t < 0) & (a < np.where(r < 172, 60, 27))
    return np.where(bare[:, None], np.where((t > 1)[:, None], hand, neck), c)


def lock_paint(seed, n_lines, r0=None, gloss=True):
    """One lock of dark hair: a lit side and a shaded one, a few pointed lines down it, ink where it borders the next, gloss where the head turns to the light."""
    rnd = np.random.default_rng(seed)
    lines = [(rnd.uniform(-0.75, 0.75), rnd.uniform(-0.1, 0.4), rnd.uniform(0.65, 1.05), rnd.uniform(0.35, 0.8)) for _ in range(n_lines)]

    def paint(q):
        v, x = q.uv[:, 1], np.sin(q.uv[:, 0] * math.tau)
        r, back = row(q.p), smooth(zed(q.p), 600, 640)
        c = mixed(HAIR, HAIR_LOW, 0.75 * smooth(r + 26 * back, 84, 150))
        c = mixed(c, HAIR_LOW, 0.6 * smooth(x + 0.12 * np.sin(v * 8 + seed), 0.42, 0.5))
        c = mixed(c, HAIR_LIT, 0.5 * smooth(-x + 0.1 * np.sin(v * 7 + seed), 0.5, 0.58) * smooth(v, 0.05, 0.25) * (1 - smooth(r, 90, 130)))
        if gloss:
            c = shine(c, q, x * 3 + seed)
        for at_, a, b, k in lines:
            t = np.clip((v - a) / (b - a), 0, 1)
            w = np.clip(4 * t * (1 - t), 0, 1) ** 0.6
            c = mixed(c, STRAND, (1 - smooth(np.abs(x - at_ * (1 - 0.3 * v)), 0.05 * w, 0.05 * w + 0.05)) * (w > 0.02) * k)
        return mixed(c, STRAND, smooth(np.abs(x), 0.955, 0.985) * 0.9)

    return paint


def shine(c, q, seed):
    """The band of gloss round the head: tongues, long and short, that end in points."""
    r, a = row(q.p), np.arctan2(off(q.p), -(zed(q.p) - 600))
    mid = np.interp(np.abs(a), [0, 0.8, 1.6, 2.3, math.pi], [59, 56, 52, 50, 57])
    u = a * 8.0
    cell, f = np.floor(u), u - np.floor(u)
    h = np.sin(cell * 12.9898 + 4.1) * 43758.5453
    h = h - np.floor(h)
    up, low = (2.5 + 6 * h) * (1 - np.abs(2 * f - 1) ** 1.5), (3.5 + 8 * ((h * 7.3) % 1)) * (1 - np.abs(2 * ((f * 2) % 1) - 1))
    on = smooth(np.minimum(r - (mid - up), (mid + low) - r), -0.35, 0.35) * (h > 0.36)
    return mixed(c, mixed(GLOSS, HAIR_LIT, 0.25 + 0.4 * ((h * 3.7) % 1)), on * 0.9)


# ---------------------------------------------------------------- hair

FRINGE = [
    f4((100, 60), (204, 60), (204, 300), (212, 334), (222, 358), (205, 338), (192, 308), (181, 268), (170, 288), (160, 306), (150, 320), (138, 328), (131, 340), (131, 352), (141, 385), (126, 370), (112, 350), (96, 330), (60, 320), (40, 60)),
    f4((196, 60), (268, 60), (262, 296), (256, 324), (255, 342), (264, 371), (240, 357), (222, 340), (211, 322), (203, 300)),
    f4((250, 60), (300, 60), (272, 264), (266, 298), (262, 322), (261, 340), (267, 361), (257, 345), (253, 320)),
    f4((266, 60), (420, 60), (396, 330), (352, 340), (340, 368), (321, 384), (329, 360), (331, 344), (322, 361), (325, 340), (312, 324), (299, 308), (284, 287), (272, 264)),
]
#        the sides, seen from his left: (z, row)
SIDES = [
    s4((930, 40), (1330, 40), (1330, 330), (1262, 340), (1240, 372), (1228, 400), (1215, 425), (1205, 466), (1194, 440), (1185, 458), (1172, 412), (1160, 434), (1160, 415), (1146, 388), (1168, 352), (1166, 322), (1152, 300), (1138, 304), (1126, 316), (1119, 345), (1107, 364), (1094, 335), (1090, 340), (1081, 366), (1080, 334), (1070, 322), (1056, 300), (1044, 306), (1032, 284), (1018, 296), (1008, 276), (994, 300), (976, 300), (962, 322), (930, 330)),
]
BACK = [b4((1340, 40), (1710, 40), (1690, 330), (1640, 372), (1606, 420), (1598, 476), (1586, 452), (1573, 480), (1562, 450), (1541, 484), (1537, 464), (1524, 489), (1511, 462), (1509, 485), (1491, 450), (1489, 480), (1476, 448), (1456, 482), (1448, 455), (1442, 420), (1410, 372), (1360, 330))]
within = lambda polys, x, y: np.max([inside(p, x, y) for p in polys], 0)


def on_shell(o, r, lift=0.0, back=False):
    """The place on the hair's surface seen at (off, row) from the front or from behind."""
    h = curve(SHELL, r)
    m, d = (h[..., 1] + h[..., 2]) / 2, (h[..., 2] - h[..., 1]) / 2
    k = np.sqrt(np.clip(1 - np.clip(np.abs(o) / h[..., 0], 0, 1) ** (2 / 0.94), 0.0, 1))
    return m + (d + lift) * k * (1 if back else -1)


def beside(z, r):
    """How far from the middle the hair's surface lies, seen from the side at (z, row)."""
    h = curve(SHELL, r)
    m, d = (h[..., 1] + h[..., 2]) / 2, (h[..., 2] - h[..., 1]) / 2
    return h[..., 0] * np.sqrt(np.clip(1 - ((z - m) / d) ** 2, 0.02, 1))


def crown(q):
    r, o, z = row(q.p), off(q.p), zed(q.p)
    a = (q.uv[:, 0] - 0.5) * math.tau / 0.98
    c = mixed(HAIR, HAIR_LOW, smooth(r + 30 * smooth(np.abs(a), 1.4, 2.6), 84, 140) * 0.85)
    # Locks fan out from the crown; each has a shaded side and an ink line between it and the next.
    fan = a + 0.10 * np.sin(r * 0.045 + a * 3) * smooth(r, 30, 90)
    rnd = np.random.default_rng(3)
    edges = np.sort((np.arange(19) + rnd.uniform(-0.3, 0.3, 19)) / 19 * math.tau - math.pi)
    fan = np.where(fan < edges[0], fan + math.tau, np.where(fan > edges[0] + math.tau, fan - math.tau, fan))
    i = np.clip(np.searchsorted(edges, fan) - 1, 0, 18)
    nxt = np.append(edges[1:], edges[0] + math.tau)[i]
    f = (fan - edges[i]) / (nxt - edges[i])
    wide = np.maximum(np.interp(r, [30, 40, 60, 90, 160], [3, 26, 48, 57, 40]), 1)
    c = mixed(c, HAIR_LOW, 0.75 * smooth(f + 0.1 * np.sin(r * 0.09 + i), 0.72, 0.76) * smooth(r, 34, 48) * 0.7)
    c = mixed(c, HAIR_LIT, 0.55 * (1 - smooth(np.abs(f - 0.22), 0.09, 0.12)) * smooth(r, 34, 44) * (1 - smooth(r, 84, 110)))
    c = shine(c, q, 0)
    d = np.minimum(f, 1 - f) * (nxt - edges[i]) * wide
    c = mixed(c, STRAND, (1 - smooth(d, 0.22, 0.55)) * 0.85 * smooth(np.sin(i * 7.7) * 20 + r, 26, 40))
    for j in range(16):
        at_, top, end = rnd.uniform(-math.pi, math.pi), rnd.uniform(36, 90), rnd.uniform(60, 150)
        if end < top + 22:
            end = top + 22
        t = np.clip((r - top) / (end - top), 0, 1)
        w = np.clip(4 * t * (1 - t), 0, 1) ** 0.6
        c = mixed(c, STRAND, (1 - smooth(np.abs((fan - at_) * wide), 0.18 * w, 0.18 * w + 0.22)) * (w > 0.02) * 0.6)
    return mixed(c, STRAND, (1 - smooth(q.edge, 0.15, 0.55)) * 0.9)


def hair():
    rows = np.concatenate([[29.65, 29.9, 30.4, 31.2, 32.4, 34.2, 36.5, 39.5, 43.5], np.arange(48, 88, 4.0), np.arange(88, 167, 1.15)])
    a = np.radians(np.linspace(-180, 180, 217))
    A, R = np.meshgrid(a, rows)
    t = curve(SHELL, rows)
    m, d = (t[:, 1] + t[:, 2]) / 2, (t[:, 2] - t[:, 1]) / 2
    v = XYZ(t[:, 0, None] * np.sign(np.sin(A)) * np.abs(np.sin(A)) ** 0.94, R, m[:, None] - d[:, None] * np.cos(A)).reshape(-1, 3)
    f = quads(len(a), len(rows))
    f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1) - 0.02, Z(np.interp(row(v[f].mean(1)), rows, m))], 1))
    ang, r, o, z = np.degrees(np.abs(A)).ravel(), R.ravel(), off(v), zed(v)
    uv = np.stack([A.ravel() / math.tau * 0.98 + 0.5, np.interp(r, [29.6, 167], [0, 1])], 1)
    ahead, sides, behind = (np.minimum(x, 6) for x in (within(FRINGE, o, r), within(SIDES, z, r), within(BACK, o, r)))
    k1, k2 = smooth(ang, 44, 50), smooth(ang, 128, 136)
    g = (ahead * (1 - k1) + sides * k1) * (1 - k2) + behind * k2
    g = np.where(r < 80, 6, g)
    n = normals(v, f)
    v, w_, f = cut_along(v, np.concatenate([uv, n, g[:, None]], 1), f, g)
    uv, n, rim = w_[:, :2], unit(w_[:, 2:5]), w_[:, 5]
    head = lambda k: Weights(rig, k).add("Bip_C_Head", 1.0).done()
    chart("crown", 1900, 760, crown)
    put("crown", v, f, uv, "crown", head(len(v)), "hair", n=n, extra=dict(edge=rim))
    chart("inside", 64, 64, lambda q: np.repeat(HAIR_LOW[None] * 0.8, len(q.uv), 0))
    inn = v - n * (0.0004 + 0.004 * smooth(rim, 0, 3))[:, None]
    put("inside", inn, f[:, ::-1], uv, "inside", head(len(v)), "liner", n=-n, keep=700)

    count = [0]

    def strand(pts, wide, thick=0.5, hold=None, top=0.55, nv=11, nu=9, lines=2, taper=0.8, sunk=3.4, full=0.62, fine=84):
        """A lock along points (off, row, z), `wide` px at its broadest, its flat side to the head, running out in a point."""
        q = np.array(pts, float)
        s_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        t = np.linspace(0, 1, nv) ** 0.92
        c = curve(np.concatenate([s_[:, None], q], 1), t * s_[-1])
        p = XYZ(*c.T)
        out = unit(p - XYZ(0, np.clip(c[:, 1] + 6, 82, 118), 600))
        p = p - out * (sunk * S * (1 - smooth(t, 0, 0.3 if sunk < 5 else 0.5)))[:, None]  # its root lies under the others
        T = unit(np.gradient(p, axis=0))
        N = unit(out - T * (out * T).sum(1, keepdims=True))
        B = np.cross(T, N)
        w = np.maximum(wide * (top + (1 - top) * smooth(t, 0, 0.35)) * np.clip((1 - t) / full, 0, 1) ** taper, 0.12) * S
        w[0] *= 0.5  # its root is not seen as a cut
        b = np.linspace(0, math.tau, nu)
        th = np.minimum(w * thick, 4.2 * S)
        v = (p[:, None] + B[:, None] * (w[:, None] * np.sin(b))[..., None] + N[:, None] * (th[:, None] * np.cos(b))[..., None]).reshape(-1, 3)
        f = quads(nu, nv)
        f = outward(v, f, np.repeat(p, nu, 0)[f].mean(1))
        i = count[0] = count[0] + 1
        chart(f"lock{i}", int(np.clip(wide * 11, 60, 150)), int(np.clip(s_[-1] * 3.2, 60, 380)), lock_paint(i, lines))
        put(f"lock{i}", v, f, grid_uv(nu, nv), f"lock{i}", head(len(v)) if hold is None else hold(t.repeat(nu), v), "hair", n=unit(normals(v, f) * 0.45 + np.repeat(out, nu, 0) * 0.55), keep=fine)

    # On the head: the fringe's locks, the sides', the back's, each a little above the one mass.
    def before(pts, wide, lift=1.6, **k):
        q = np.array(f4(*pts))
        strand(np.stack([q[:, 0], q[:, 1], on_shell(q[:, 0], q[:, 1], lift * np.linspace(0.2, 1, len(q)))], 1), wide, **k)

    def aside(pts, wide, lift=1.4, **k):
        q = np.array(s4(*pts))
        x = beside(q[:, 0], q[:, 1]) + lift * np.linspace(0.2, 1, len(q))
        for sg in (1, -1):
            strand(np.stack([sg * x, q[:, 1], q[:, 0]], 1), wide, **k)

    def behind_(pts, wide, lift=1.6, both=True, **k):
        q = np.array(b4(*pts))
        for sg in (1, -1) if both else (1,):
            strand(np.stack([sg * q[:, 0], q[:, 1], on_shell(q[:, 0], q[:, 1], lift * np.linspace(0.2, 1, len(q)), True)], 1), wide, **k)

    if "NOLOCK" in os.environ:
        before = aside = behind_ = lambda *a, **k: None
    before([(226, 128), (212, 180), (212, 240), (226, 310), (265, 373)], 7.4, thick=0.3, lines=4, taper=0.62)
    before([(232, 128), (258, 180), (268, 240), (262, 300), (268, 363)], 4.0, thick=0.4, lines=2, lift=1.0)
    before([(220, 130), (192, 180), (186, 240), (194, 300), (223, 360)], 4.4, thick=0.4, lines=2, lift=1.0)
    before([(214, 126), (168, 172), (148, 230), (150, 290), (137, 330)], 6.4, thick=0.34, lines=3, lift=1.2)
    before([(244, 126), (290, 172), (302, 226), (306, 280), (317, 338)], 6.0, thick=0.34, lines=2, lift=1.2)
    # The locks at the temples: over the outer end of the brow, then in to the cheek before the ear.
    for sg in (1, -1) if "NOLOCK" not in os.environ else ():
        strand([(sg * 6, 35, 578), (sg * 27, 48, 562), (sg * 43, 72, 561), (sg * 44, 97, 575), (sg * 33.5, 127, 588)], 9.0, 0.3, lines=3, nv=14, taper=0.75, full=0.42)
        strand([(sg * 8, 34.5, 581), (sg * 34, 46, 572), (sg * 51, 72, 575), (sg * 49, 98, 587), (sg * 38, 126.5, 598)], 9.0, 0.3, lines=3, nv=14, taper=0.75, full=0.42)
        strand([(sg * 5, 36, 575), (sg * 22, 52, 556), (sg * 36, 74, 550), (sg * 42, 90, 558), (sg * 43, 106, 570)], 7.6, 0.3, lines=2, nv=13, taper=0.75, full=0.45)
    for sg in (1, -1):
        strand([(sg * 14, 36, 570), (sg * 32, 54, 558), (sg * 41.5, 80, 560), (sg * 43.5, 104, 571), (sg * 40, 122, 582)], 7.6, 0.34, lines=2, nv=18, nu=11, taper=0.9, full=0.7, fine=220)
        strand([(sg * 16, 36, 576), (sg * 40, 54, 572), (sg * 49, 80, 578), (sg * 47.5, 106, 588), (sg * 43, 127, 595)], 7.6, 0.34, lines=2, nv=18, nu=11, taper=0.9, full=0.7, fine=220)
    aside([(1040, 118), (1052, 190), (1072, 270), (1082, 366)], 5.6, thick=0.36, lines=3, lift=1.2)
    aside([(1046, 114), (1082, 180), (1104, 260), (1107, 365)], 6.6, thick=0.36, lines=3, lift=1.8)
    aside([(1052, 112), (1112, 170), (1150, 235), (1171, 318)], 7.4, thick=0.34, lines=3, lift=2.2)
    aside([(1058, 110), (1140, 150), (1196, 220), (1218, 294)], 7.4, thick=0.34, lines=3, lift=2.4)
    aside([(1066, 106), (1160, 128), (1226, 196), (1250, 284)], 7.0, thick=0.34, lines=3, lift=2.4)
    aside([(1168, 250), (1186, 310), (1178, 372), (1159, 436)], 5.4, thick=0.36, lines=2, lift=1.0, sunk=9)
    aside([(1200, 260), (1212, 330), (1204, 396), (1184, 460)], 5.8, thick=0.36, lines=2, lift=1.2, sunk=9)
    behind_([(1520, 126), (1500, 200), (1504, 262), (1528, 312)], 7.6, lift=2.2, both=False, thick=0.32, lines=3)
    behind_([(1506, 126), (1462, 190), (1454, 256), (1488, 334)], 7.2, lift=2.0, thick=0.32, lines=3)
    behind_([(1490, 122), (1426, 180), (1406, 250), (1420, 330)], 7.0, lift=1.8, thick=0.32, lines=3)
    behind_([(1524, 280), (1512, 360), (1514, 430), (1524, 490)], 6.8, lift=1.2, both=False, thick=0.34, lines=3, sunk=9)
    behind_([(1488, 290), (1474, 360), (1482, 430), (1508, 486)], 5.4, lift=1.4, thick=0.34, lines=2, sunk=9)
    behind_([(1456, 290), (1446, 360), (1462, 430), (1489, 481)], 5.2, lift=1.4, thick=0.34, lines=2, sunk=9)
    behind_([(1430, 300), (1426, 370), (1440, 430), (1455, 483)], 4.6, lift=1.2, thick=0.34, lines=2, sunk=9)

    # What leaves it: the locks of the outline, from the front (his left, his right), from the side (before, behind).
    def out(pts, zs, wide, thick=0.75, **k):
        q = np.array(f4(*pts))
        strand(np.stack([q[:, 0], q[:, 1], np.interp(np.linspace(0, 1, len(q)), np.linspace(0, 1, len(zs)), zs)], 1), wide * 1.2, thick, **dict(dict(top=0.8, taper=0.9, sunk=7), **k))

    out([(262, 118), (300, 114), (345, 146), (380, 180), (411, 194)], (590, 598, 604), 7.4, 0.62, lines=3, top=0.3)
    out([(196, 118), (150, 118), (108, 146), (76, 180), (45, 192)], (590, 598, 604), 7.4, 0.62, lines=3, top=0.3)
    out([(366, 184), (388, 222), (402, 254), (420, 280)], (606, 610, 606), 6.4, 0.66)
    out([(92, 184), (72, 222), (57, 252), (35, 279)], (606, 610, 606), 6.4, 0.66)
    out([(388, 252), (396, 286), (400, 310), (409, 331)], (590, 588, 586), 5.4, 0.62)
    out([(70, 252), (62, 288), (58, 312), (46, 332)], (590, 588, 586), 5.4, 0.62)
    out([(388, 262), (388, 306), (386, 334), (392, 358)], (622, 622, 620), 5.4, 0.6)
    out([(70, 262), (71, 308), (73, 336), (64, 361)], (622, 622, 620), 5.4, 0.6)
    out([(374, 290), (374, 330), (370, 356), (373, 376)], (600, 600, 598), 4.2, 0.55)
    out([(84, 290), (84, 332), (87, 356), (83, 374)], (600, 600, 598), 4.2, 0.55)

    def along_side(pts, os_, wide, thick=0.7, both=False, **k):
        q = np.array(s4(*pts))
        x = np.interp(np.linspace(0, 1, len(q)), np.linspace(0, 1, len(os_)), os_)
        for sg in (1, -1) if both else (1,):
            strand(np.stack([sg * x, q[:, 1], q[:, 0]], 1), wide * 1.2, thick, **dict(dict(top=0.8, taper=0.9, sunk=7), **k))

    along_side([(1034, 122), (1000, 116), (960, 126), (922, 129)], (0, -10, -20), 6.0, 0.55)
    along_side([(985, 136), (950, 170), (930, 200), (907, 227)], (14, 22, 26), 6.4, 0.6)
    along_side([(985, 140), (944, 184), (924, 232), (900, 295)], (-14, -24, -30), 6.6, 0.6)
    along_side([(940, 200), (922, 256), (922, 306), (918, 343)], (3, 6, 8), 5.4, 0.55)
    along_side([(1090, 108), (1160, 104), (1210, 126), (1240, 146), (1273, 153)], (8, 14, 18), 7.6, 0.6, lines=3, top=0.3)
    along_side([(1226, 150), (1254, 180), (1274, 208), (1297, 241)], (-12, -20, -22), 7.4, 0.62)
    along_side([(1262, 210), (1274, 240), (1282, 264), (1290, 289)], (22, 24, 25), 6.4, 0.6)
    along_side([(1266, 240), (1272, 270), (1280, 290), (1296, 310)], (-8, -10, -10), 6.4, 0.6)
    along_side([(1262, 280), (1262, 316), (1256, 346), (1250, 377)], (16, 18, 18), 5.6, 0.55, both=True, sunk=12)
    along_side([(1240, 330), (1236, 366), (1230, 390), (1232, 414)], (8, 9, 9), 5.2, 0.55, both=True, sunk=12)
    along_side([(1222, 380), (1214, 420), (1210, 440), (1215, 460)], (12, 13, 13), 4.6, 0.55, both=True, sunk=12)
    for sg in (1, -1):  # and between back and side, for whoever stands at three quarters
        for q, wide in (([(26, 42, 622), (43, 56, 632), (54, 69, 637), (60, 77, 641)], 7.4), ([(34, 58, 636), (45, 78, 645), (50, 92, 648), (54, 102, 651)], 7.0), ([(30, 78, 645), (40, 98, 649), (45, 111, 648), (48, 119, 649)], 6.2), ([(44, 66, 618), (55, 88, 624), (58, 101, 626), (61, 109, 629)], 6.2)):
            strand([(sg * o, r, z) for o, r, z in q], wide * 1.1, 0.6, top=0.7, taper=0.9, sunk=7)
    # From the crown: one over each side, one back, and the curl that stands up (sheets 02 and 06 have it lean to his right).
    crown_ = lambda name, pts: (lambda nm: lambda t, v: rig.column(nm, "Bip_C_Head", t * (len(pts) - 0.4)).done())(rig.chain(name, pts, "Bip_C_Head"))
    tip = lambda name, q: crown_(name, [XYZ(*p) for p in q])
    out([(224, 122), (204, 102), (178, 95), (148, 101), (114, 121)], (592, 586, 580), 4.2, 0.6, sunk=2, hold=tip("HairTuftR_", [(-9, 28, 588), (-18, 25.5, 585)]))
    along_side([(1042, 116), (1070, 98), (1120, 89), (1160, 95), (1206, 112)], (2, 6, 10), 3.8, 0.6, sunk=2, hold=tip("HairTuftB_", [(5, 29, 592), (7, 26, 610)]))
    curl = [(0.6, 37, 583), (0.2, 28, 580.5), (-0.4, 21, 579), (-4.5, 15, 582), (-12, 11.6, 588), (-23, 11.8, 594)]
    strand(curl, 3.3, 0.85, sunk=0, hold=tip("HairCurl_", [curl[0], (-0.2, 24, 580), (-6, 14, 583)]), top=0.75, nv=14, lines=1, taper=0.75)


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

    def stand(name, open_, top, low, half, front, back, thick, paint, mat="cloth"):
        """A collar that stands: open in front by `open_` px, its upper and lower edge rows by the turn round the neck."""
        prof = [(0.0, 0.0), (0.25, 0.0), (0.5, 0.0), (0.75, 0.0), (0.97, 0.0), (1.0, -0.4), (1.0, -thick + 0.4), (0.97, -thick), (0.6, -thick), (0.0, -thick)]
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
        outer = f.max(1) < nu * 5
        c_ = p[f].mean(1) - cen
        c_[:, 1] = 0
        if (q[outer] * c_[outer]).sum() < 0:
            f = f[:, ::-1]
        edge = np.minimum(a - a0, math.tau - a0 - a) * half(1.0)
        extra = dict(h=np.repeat([x for x, _ in prof], nu), inn=np.repeat([float(i > 5) for i in range(nv)], nu), e=np.tile(edge, nv), high=np.tile(np.interp(turn_, *low) - np.interp(turn_, *top), nv))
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

    stand("collar", 20.8, ([0, 35, 60, 90, 180], [156.5, 156.5, 158, 158.5, 154.5]), ([0, 35, 60, 90, 180], [197, 196, 188, 184, 186]), lambda h: 36 - 0.4 * h, lambda h: 580.5 + 0.5 * h, lambda h: 651 - 2 * h, 2.6, outer)
    stand("stand", 2.6, ([0, 20, 60, 180], [170, 169.5, 166, 160]), ([0, 40, 60, 180], [201, 198, 192, 186]), lambda h: 31 - 2.2 * h, lambda h: 575.5 + 3.5 * h, lambda h: 645 - 1.5 * h, 1.6, inner)
    # The neck runs on up behind the jaw and under the hair.
    ro = np.linspace(112, 174, 16)
    v = rings([[112, 32, 596, 648], [122, 30.6, 598, 645.5], [132, 28.6, 600, 642.5], [142, 26, 599, 639.6], [152, 23.8, 594, 637.4], [162, 22.4, 590, 636.4], [174, 22.4, 588.5, 636.4]], ro, 48)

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
        for u, a, b, l in ((0.24, 0.012, 0.022, 414), (0.5, 0.018, 0.034, 440), (0.78, 0.016, 0.034, 414), (0.92, 0.008, 0.026, 470)):
            f = np.interp(r, [l, HEM], [a, b]) * smooth(r, l - 10, l + 120)
            d = k - u - 0.004 * np.sin(r * 0.012 + u * 9)
            c = mixed(c, COAT_LOW, (1 - smooth(np.abs(d), f, f + 0.003)) * smooth(r, l - 5, l + 5) * 0.8)
        c = mixed(c, COAT * 1.16, 0.6 * (1 - smooth(np.abs(k - 0.36), 0.012, 0.016)) * smooth(r, 460, 560))
        c = mixed(c, COAT_LOW * 0.75, 1 - smooth(r, 413, 416))  # the belt's shade
        c = mixed(c, INK, line(q.back, 0.5) * (r < 545) * 0.8)
        c = border(c, q, COAT)
        c = mixed(c, TRIM_LOW, 0.55 * (c.min(1) > 180) * (np.sin(k * math.tau * 3.5 + 0.8) < -0.55))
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
        for at_, a, b in ((-0.78, 0.05, 0.07), (-0.36, 0.06, 0.06), (0.14, 0.10, 0.07), (0.60, 0.07, 0.07)):  # broad quiet folds, as sheet 03 has them
            c = mixed(c, COAT_LOW, 0.85 * (1 - smooth(np.abs(u - at_ - 0.02 * np.sin(r * 0.01 + at_ * 5)), np.interp(r, [190, 750], [a, b]), np.interp(r, [190, 750], [a, b]) + 0.008)))
        for at_ in (-0.58, 0.38, 0.84):
            c = mixed(c, COAT * 1.2, 0.5 * (1 - smooth(np.abs(u - at_), 0.012, 0.02)) * smooth(r, 260, 360))
        c = mixed(c, COAT_LOW * 0.8, 0.8 * (1 - smooth(r, 188, 192)))
        # White down both sides and round the tails; one side of each slit has it broad.
        on = smooth(r, 192, 198)
        gap = -np.max([inside(p, q.x, r) for p in CAPE_SLITS], 0)
        c = mixed(c, TRIM, line(q.side - 7.4, 1.2) * on)
        c = mixed(c, TRIM, line(q.hem - 23, 1.9) * (gap > 2.4) * (q.side > 5))
        broad = np.minimum(np.minimum(q.hem - 14.5, q.side - 3.2), np.where((q.x < 32) & (q.x > 0) | (q.x < -20) & (q.x > -33.2), gap - 3.8, 9))
        broad = np.where(r < 194, 9, broad)
        c = mixed(c, INK, line(broad, 0.6) * 0.8)
        c = mixed(c, TRIM, 1 - smooth(broad, -0.35, 0.35))
        return mixed(c, TRIM_LOW, 0.5 * (c.min(1) > 180) * (np.sin(u * math.pi * 3.6 + 0.4) > 0.6))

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

    chart("shoe", 640, 300, upper)
    chart("sole", 128, 128, lambda q: mixed(SHOE_LOW * 1.15, SHOE_LIT, 0.7 * smooth(np.abs(q.n[:, 1]), 0.75, 0.25) * smooth(q.uv[:, 1], 0.62, 0.35)))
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
        loaf("shoe", x0 + t[:, 0, None] * sx * waist(z), np.repeat(ro[:, None], 37, 1), z, "shoe")
        for name, rows_, z0, z1, half in (("welt", (991, 991.4, 998, 998.6), 516.6, 655.6, 24.4), ("sole", (998, 998.4, 1003.4, 1004), 516.8, 594, 24.2), ("heel", (985, 985.6, 1003.4, 1004), 606, 654.8, 20.4)):
            sq = 1 / 1.35
            sx, cz = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** sq, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (sq if name != "heel" else 0.5)
            rr = np.array([rows_[0], rows_[1], rows_[2], rows_[3], rows_[3]])
            k = np.array([0.97, 1, 1, 0.97, 0.02])[:, None]
            z = (z0 + z1) / 2 - (z1 - z0) / 2 * cz * k
            loaf(name, x0 + half * sx * k * (waist(z) if name != "heel" else 1), np.repeat(rr[:, None], 37, 1), z, "sole")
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

FACEW = [[50, 44], [68, 44], [84, 43.4], [98, 42], [108, 40.8], [118, 39.4], [128.7, 36.6], [135.7, 33.2], [142.8, 29.4], [148, 25.7], [153.3, 20.4], [158.6, 14], [162, 9.4], [164.6, 5.6], [166.4, 1.6]]
#        row   the profile's edge in the side view, z
PROFILE = [[84, 556], [100, 556.5], [112, 557.6], [119, 555.6], [125, 551.4], [131, 546.8], [132.6, 546.4], [136, 549.4], [140, 553.6], [144, 554.2], [147.4, 557.4], [151, 558.4], [155, 560.6], [159, 561.8], [162, 562.8], [164.5, 564.6], [166.2, 568]]
#      the jaw's edge from the chin to the lobe, in the side view: (z, row)
JAW = [[566, 166.2], [568.1, 166.3], [575.2, 164.8], [582.4, 162], [590.5, 157.8], [597.6, 152.3], [603, 144.4], [607, 134], [608.4, 130]]
EYE = (21.1, 111.8)  # off, row
EYES = 1.05
IRIS = (5.65 * EYES, 5.6 * EYES)
eye_ = lambda *q: np.array([((x - 291) / H4, (y - 342) / H4) for x, y in q]) * EYES  # traced on sheet 04, his left eye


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
        k = curve(FACEW, r)[..., 0] / np.interp(r, now[:, 0], now[:, 1])
        k = 1 + (np.clip(k, 0.74, 1.3) - 1) * smooth(r, 56, 74)
        out = p * np.stack([k, np.ones_like(k), np.ones_like(k)], -1)
        # The eyes where they are drawn: narrower than the base body's, level.
        g = np.exp(-(((np.abs(off(out)) - EYE[0]) / 17) ** 4) - ((r - ey) / 14) ** 4)
        out[..., 1] += g * (-(EYE[1] - ey) + (r - ey) * 0.2) * S
        out[..., 0] += g * -np.sign(off(out)) * (EYE[0] - eo * np.interp(ey, now[:, 0], np.interp(now[:, 0], *np.array(FACEW).T) / now[:, 1])) * S
        a, r = np.abs(off(out)), row(out)
        out[..., 2] += 0.26 * np.maximum(a - 17, 0) * smooth(r, 88, 100) * (1 - smooth(r, 122, 136)) * (1 - smooth(a, 37, 42)) * (zed(out) < 600) * S
        d = np.interp(r, side[:, 0], side[:, 1]) * smooth(r, 80, 92)
        nose = np.exp(-(((r - 129) / 9) ** 2))
        out[..., 2] += d * S * np.exp(-((a / (13 - 7.5 * nose)) ** 2)) * (out[..., 2] < 0)
        # The chin stands forward, and from it the jaw's edge climbs straight to the corner under the ear.
        out[..., 2] -= 4.6 * S * smooth(r, 156, 166) * smooth(zed(out), 568, 574) * (1 - smooth(zed(out), 584, 596))
        z = zed(out)
        out[..., 1] += np.maximum(r - np.interp(z, *np.array(JAW).T) - 0.4, 0) * smooth(z, 569, 574) * 0.9 * S
        return out

    side = np.array([[0, 0], [999, 0]], float)
    q = warp(v)[np.unique(tri[skin[0]])]
    q = q[np.abs(off(q)) < 2.5]
    rr = np.arange(84, 167, 2.5)
    edge = np.array([zed(q[np.abs(row(q) - k) < 3.2]).min() if (np.abs(row(q) - k) < 3.2).any() else np.nan for k in rr])
    good = np.isfinite(edge)
    print("profile, row: as it was, as drawn", [(int(a), round(float(b)), round(float(np.interp(a, *np.array(PROFILE).T)))) for a, b in zip(rr[good][::4], edge[good][::4])])
    d = np.interp(rr[good], *np.array(PROFILE).T) - edge[good]
    side = np.stack([rr[good], np.convolve(np.pad(d, 1, "edge"), [0.25, 0.5, 0.25], "valid")], 1)
    v1 = warp(v)
    m1 = np.stack([warp(v + d) - v1 for d in morph])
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
        c = mixed(c, SKIN_LOW, 0.95 * smooth(within(FRINGE, o - 0.4, r - 1.7), -0.35, 0.35) * ahead)  # the fringe's shade, hard-edged
        c = mixed(c, SKIN_LOW, 0.95 * smooth(within(SIDES, z + 0.4, r - 1.6), -0.35, 0.35) * smooth(z, 584, 590))
        c = mixed(c, SKIN_LOW, 0.7 * smooth(r, 96, 90))
        # Nose: a thin line down the bridge, a short dark one beneath; mouth: two strokes, a tint for the lower lip.
        nose, m4 = RGB(0xCF8F85, 0x5A2E30)
        c = mixed(c, nose, 0.75 * pen(f4((228.6, 358), (228.4, 377), (228.8, 396)), o, r, 0.24, 0.2) * smooth(np.abs(r - 122.6), 0.6, 1.6))
        c = mixed(c, m4, 0.9 * pen(f4((228.3, 402), (228.4, 407), (229.2, 413)), o, r, 0.3, 0.2))
        c = mixed(c, np.array([255.0, 247, 240]), 0.75 * np.exp(-((o + 1.6) / 0.9) ** 2 - ((r - 130.6) / 2.2) ** 2))
        w_ = np.minimum(pen(f4((207, 442.5), (229, 437.6), (253, 442.5)), o, r, 0.32, 0.2), 1)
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
    piece("face", f, lambda p: np.stack([0.5 + off(p) / 100, (row(p) - TOP_) / 110], 1), "face", "face", n=n, under=-calm(v1, f, 1)[:, 1])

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
    for sg in (1, -1):
        e = rim[(np.sign(off(v1[rim])) == sg) & (row(v1[rim]) > 129) & (zed(v1[rim]) > 566) & (zed(v1[rim]) < 612)]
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
        wide = np.interp(u, [0, 0.1, 0.3, 0.5, 0.62, 0.8, 0.95, 1], [0.05, 0.4, 0.42, 0.12, 0.1, 0.42, 0.36, 0.1]) * S
        vv = np.concatenate([mid + o_ * 0.35 * S + side_ * wide[:, None], mid + o_ * 0.35 * S - side_ * wide[:, None]])
        f2 = np.array([[i, i + 1, i + 40] for i in range(39)] + [[i + 1, i + 41, i + 40] for i in range(39)])
        f2 = np.concatenate([f2, f2[:, ::-1]])
        put(f"jawink{sg}", vv, f2, np.full((80, 2), 0.5), "jawink", head(80), "lash", n=np.concatenate([o_, o_]), morph=np.concatenate([mm, mm], 1), keep=True)

    # The ears are the base body's; what is hollow in them is drawn, as sheet 04 has it.
    HOLLOW = s4((1130, 336), (1134, 322), (1141, 311), (1149, 306), (1157, 314), (1160, 330), (1157, 346), (1149, 360), (1138, 364), (1128, 372), (1127, 360), (1135, 348), (1132, 340))
    LINES = [s4((1132, 328), (1139, 314), (1147, 307), (1155, 312), (1159, 326)), s4((1131, 331), (1143, 331), (1150, 341), (1150, 354), (1141, 361), (1129, 363), (1125, 371)), s4((1133, 334), (1137, 341), (1134, 350), (1127, 360))]

    def ear(q):
        r, z = row(q.p), zed(q.p)
        c = mixed(np.repeat(SKIN[None], len(r), 0), SKIN_LOW, 0.4 * smooth(r, 126, 131))
        c = mixed(c, ROSE, 0.9 * smooth(inside(HOLLOW, z, r), -0.25, 0.25))
        for l in LINES:
            c = mixed(c, RGB(0x5A2A2A)[0], pen(l, z, r, 0.34, 0.22) * 0.95)
        return mixed(c, SKIN_LOW, smooth(inside([(603, 90), (606, 90), (606, 140), (598, 140)], z, r), 0, 1) * 0.0)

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

    chart("white", 64, 128, lambda q: mixed(RGB(0xAEB2C8)[0], RGB(0xF7F8FB)[0], smooth(q.uv[:, 1], 0.36, 0.5)))
    piece("white", tri[key("EyeWhite")], lambda p: np.stack([np.clip(0.5 + off(p) / 100, 0, 1), np.clip((row(p) - 100) / 24, 0, 1)], 1), "white", "eye")

    def iris(q):
        x, y = (q.uv - 0.5).T * 2.24  # 1 at the rim
        k = np.hypot(x, y)
        night, deep, mid, low, glow = RGB(0x0B0E1C, 0x2B3A8C, 0x3F6FC2, 0x62AEE6, 0xB4E4FA)
        c = mixed(deep, mid, smooth(y + 0.12 * np.cos(x * 5), -0.12, 0.06))
        c = mixed(c, low, smooth(y - 0.16 - 0.08 * np.cos(x * 7.5), -0.05, 0.08))
        c = mixed(c, glow, smooth(y - 0.46 - 0.1 * np.cos(x * 6), -0.08, 0.12) * 0.85)
        c = mixed(c, glow, 0.45 * smooth(np.sin(np.arctan2(y - 0.05, x) * 13), 0.6, 0.9) * smooth(k, 0.45, 0.6) * (y > -0.05) * (y < 0.5))
        c = mixed(c, night, 1 - smooth(np.hypot(x / 0.23, (y + 0.02) / 0.30), 0.92, 1.05))
        c = mixed(c, night, smooth(k, 0.86, 0.93))
        c = mixed(c, night, 0.55 * smooth(y, -0.42, -0.6))
        return np.concatenate([c, 255 * (1 - smooth(k, 0.98, 1.03))[:, None]], 1)

    def spark(q):
        x, y = q.ex * q.sg, q.er
        a = 1 - smooth(np.hypot((x + 3.3 + 0.2 * y) / 1.35, (y + 1.1) / 0.85), 0.85, 1.05)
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
    under = [eye_((275, 353.6), (285, 355.4), (300, 355.8), (312, 353.2)), eye_((294, 356), (297, 357.6))]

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

    top, low = eye_((255, 323), (266, 316.4), (280, 311.4), (297, 306.8), (312, 304.4), (332, 307)), eye_((255, 325), (268, 320.4), (282, 315.4), (297, 310.6), (312, 306.8), (332, 307.6))

    def brow(q):
        x, y = q.ex, q.er
        t_, l_ = curve(top, x)[:, 0], curve(low, x)[:, 0]
        a = smooth(np.minimum(y - t_, l_ - y), -0.16, 0.16) * (x > top[0, 0]) * (1 - smooth(x, 12.5, 14.6))
        return np.concatenate([np.repeat(RGB(0x15141B)[0][None], len(x), 0), 255 * a[:, None]], 1)

    card("brow", ((-14, 16), (-16, -4)), 1.6, ("FaceBrow",), 0.0015, brow, 16)


if __name__ == "__main__":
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
    shoes()
    down = lambda a, b, k: [(rig.TPOSE[b] - rig.TPOSE[a]) * t for t in np.linspace(0, 1, k)]
    colliders = [("Bip_C_UpperChest", [P(0, 0.06, 0.012), P(0, -0.04, 0.012)], 0.1), ("Bip_C_Hips", [P(-0.045, -0.01, 0.0), P(0.045, -0.01, 0.0)], 0.105)]
    for s in "LR":
        colliders += [(f"Bip_{s}_UpperLeg", down(f"Bip_{s}_UpperLeg", f"Bip_{s}_LowerLeg", 5), 0.087), (f"Bip_{s}_LowerLeg", down(f"Bip_{s}_LowerLeg", f"Bip_{s}_Foot", 5), 0.066)]
    named = lambda n, **k: dict(name=f"Eli_Painted_{n}", **k)
    sheet = model.write(OUT, "Elian",
        dict(face=named("Face_SKIN", shade=(0.985, 0.93, 0.91), outline=True), eye=named("Eye_FACE"), lash=named("Lash_FACE", blend="blend"), cloth=named("CLOTH", shade=SHADE["cloth"], outline=True), steel=named("Steel_CLOTH", shade=(0.74, 0.74, 0.84), outline=True), metal=named("Gold_CLOTH", shade=(0.76, 0.77, 0.84), outline=True), skin=named("Skin_SKIN", shade=SHADE["skin"], outline=True), hair=named("HAIR", shade=SHADE["hair"], outline=True), liner=named("Liner_CLOTH", shade=(0.80, 0.80, 0.84))),
        # stiffness, gravity, drag, radius, what it lies on
        dict(HairTuft=(1.4, 0.02, 0.35, 0.006, []), HairCurl=(1.3, 0.0, 0.3, 0.006, []), **({} if "BARE" in os.environ else dict(Coat_=(1.5, 0.05, 0.36, 0.012, [1, 2, 3, 4, 5]), **({} if os.environ.get("CAPE") == "0" else dict(CoatCape=(1.2, 0.05, 0.36, 0.022, [0, 1, 2, 3, 4, 5])))))), colliders)
    if len(sys.argv) > 3:
        Image.fromarray(sheet[..., :3]).resize((2048, 2048)).save(sys.argv[3])
