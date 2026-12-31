"""Borin Emberhand, the smith of Caldrath (#285): a dwarf of 1.36 m, as broad as a door, a copper beard in three plaits with rings of brass.

    python3 assets-src/characters/smith.py .cache/smith.vrm            # about 12 s

He stands on the king's file as Sebastian does: the same builder, face and combed hair. What makes him another man is in OTHER; his clothes are in
this file. He is dressed at a tall man's size, where every table of the builder counts, and then every bone grows or shrinks in its own way
(`BUILD`): short legs, a barrel of a chest, arms like other people's thighs, a head that keeps its size. No townsman scaled down.
The beard is laid on afterwards, on the body he has then. Numbers count in px of Elian's sheet: `row` down from the crown, `off` from the middle (+ his left).
"""
import math
import os
import sys
import types

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = sys.argv[1]

# Each must be found exactly once in king.py.
OTHER = [
    ('"(996.0, 2.03, 610.0) if BASE"', '"(996.0, 1.90, 610.0) if BASE"'),
    ('"SMALL = 0.915"', '"SMALL = 0.945"'),
    ("RGB(0x24160F, 0x7E5426, 0xB5843C, 0xDDB769, 0xF9EBBE)", "RGB(0x1B2320, 0x3F6457, 0x679A80, 0x9CC8A6, 0xE0F2DC)"),  # sea-green eyes
    ("""    ("* (1 - smooth(x, 15.4, 16.8))", "* (1 - smooth(x, 15.4, 16.8)) * (1 - (q.sg > 0) * (1 - smooth(np.abs(x + 0.6 - 0.24 * (y + 10)), 0.8, 1.15)))"),  # the scar parts his left brow\n""", ""),
    ("top, low = np.array([(-11.6, -11.2), (-5.5, -12.2), (2.5, -13.4), (9.5, -13.3), (17.4, -8.8)]), np.array([(-11.6, -8.0), (-5.5, -8.9), (2.5, -10.2), (9, -10.8), (17.4, -8.6)])",
     "top, low = np.array([(-14.4, -11.6), (-6.5, -14.8), (2.5, -17.6), (10.5, -17.4), (19.6, -8.6)]), np.array([(-14.4, -5.6), (-6.0, -7.0), (2.5, -8.8), (10, -9.6), (19.6, -8.2)])"),  # brows like hedges
    ("RGB(0xE9E9F0, 0xFCFCFD, 0xA6A7BD, 0xFFFFFF, 0x55566C, 0x8C8DA4)", "RGB(0xA54E2A, 0xCB6E3B, 0x6E2D1E, 0xF2AE6C, 0x34120F, 0x551F18)"),  # copper
    ("RGB(0xB3AEB6)", "RGB(0x9A4626)"), ("RGB(0x7F7986)", "RGB(0x6A2A1C)"), ("RGB(0xD8D5DA)", "RGB(0xC0673A)"),
    ("RGB(0xF8E2D1, 0xDDB2A0, 0xCE9C8C, 0xC79184)", "RGB(0xF3CDB0, 0xD49C82, 0xC48A72, 0xCB7F6C)"),  # fire-tanned
]
src = open(os.path.join(HERE, "king.py")).read().split('\nif __name__ == "__main__":')[0]
for was, to in OTHER:
    assert src.count(was) == 1, ("king.py has changed: look at OTHER", was, src.count(was))
    src = src.replace(was, to)
k = types.ModuleType("king")
k.__file__ = os.path.join(HERE, "king.py")
sys.modules["king"] = k
exec(compile(src, k.__file__, "exec"), k.__dict__)
h, outfits = k.h, k.outfits
from kit import P, RGB, Weights, cut_folds, curve, grid_uv, inside, line, mixed, normals, outward, pen, quads, smooth, tress, unit

XYZ, S, rig, put, chart = h.XYZ, h.S, h.rig, h.put, h.chart
row, off, zed = h.row, h.off, h.zed

LINEN, LINEN_LOW, LINEN_LIT = RGB(0xE9DCC4, 0xBFA68C, 0xF8F0DF)
HIDE, HIDE_LOW, HIDE_LIT, HIDE_DEEP = RGB(0x6E452F, 0x4C2C20, 0x906045, 0x33201A)
DARK, DARK_LOW, DARK_LIT = RGB(0x3D3532, 0x2A2322, 0x5A4E48)
WOOL, WOOL_LOW = RGB(0x46505C, 0x303843)
BRASS, BRASS_LIT, BRASS_LOW, BRASS_DEEP = RGB(0xD9A548, 0xFFE6A2, 0x9C6828, 0x5E3A18)
IRON, IRON_LIT, IRON_LOW = RGB(0x7C828E, 0xC3C8D2, 0x494D59)
SOOT, INK = RGB(0x3A2C2A)[0], h.INK

#              across, up, deep: how each bone grows, in the T-pose (along the arm x is its length)
BUILD = dict(Hips=(1.38, 0.84, 1.36), Spine=(1.46, 0.80, 1.38), Chest=(1.46, 0.88, 1.26), UpperChest=(1.46, 0.96, 1.22), Neck=(1.62, 0.34, 1.5), Head=(1.25, 1.18, 1.21),
             Shoulder=(1.40, 0.95, 1.30), UpperArm=(0.84, 1.78, 1.80), LowerArm=(0.82, 1.92, 1.86), Hand=(1.30, 1.42, 1.36), UpperLeg=(1.38, 0.50, 1.36), LowerLeg=(1.36, 0.51, 1.36), Foot=(1.36, 1.0, 1.20), ToeBase=(1.36, 1.0, 1.20))

# ---------------------------------------------------------------- hair: the king's, every loose strand combed in

for name in [n for n in h.LOCKS if n[:2] in ("f_", "w_")]:
    del h.LOCKS[name]
h.FRINGE = h.FRINGE[-1:]


def nose_and_years():
    """A nose one remembers, and what a hundred and forty years at a fire leave: lines at the eyes, a burnt cheek, soot."""
    for p in h.model.parts:
        if p["name"] == "face":
            v = p["v"]
            o, r = off(v), row(v)
            ahead = 1 - smooth(zed(v), 556, 566)
            tip = np.exp(-(((r - 129.5) / 6.0) ** 2)) * np.exp(-((np.abs(o) / 8.5) ** 4)) * ahead
            bridge = np.exp(-(((r - 117) / 8.0) ** 2)) * np.exp(-((np.abs(o) / 6.0) ** 2)) * ahead
            v = v.copy()
            v[:, 0] *= 1 + 0.85 * tip + 0.45 * bridge
            v[:, 2] -= (5.4 * tip + 3.2 * bridge) * S
            v[:, 1] -= 0.8 * tip * S
            p["v"] = v
    was = h.model.charts["face"]["paint"]
    RED, SOFT = RGB(0xA8604C, 0xD8937C)

    def paint(q):
        c = was(q)
        o, r = off(q.p), row(q.p)
        a = np.abs(o)
        # The fire has been at his nose and cheeks.
        c = mixed(c, SOFT, 0.55 * smooth(1 - (a / 8.5) ** 2 - ((r - 130) / 5.5) ** 2, 0, 0.5))
        c = mixed(c, SOFT, 0.30 * smooth(1 - ((a - 26) / 11) ** 2 - ((r - 126) / 6.5) ** 2, 0, 0.6))
        x, y = a - h.EYE[0], r - h.EYE[1]
        for way, wide, much in (([(-11, 8.6), (-3, 11.2), (6, 10)], 0.5, 0.6), ([(19.4, -1), (26, -4.4)], 0.5, 0.65), ([(19.8, 2.0), (27, 2.6)], 0.5, 0.65), ([(18.8, 5.0), (25, 8.4)], 0.45, 0.55),
                                ([(-19, -27.5), (-8, -29.4), (6, -27.4)], 0.5, 0.5), ([(-17, -34.5), (-6, -36), (3, -35)], 0.45, 0.45), ([(-18.2, -18), (-17.2, -12), (-18.4, -7)], 0.55, 0.7)):
            c = mixed(c, RED, much * pen(way, x, y, wide, 0.25))
        # The wings of the nose and its shade.
        c = mixed(c, RED, 0.85 * pen([(8.4, 127.5), (10.2, 130.6), (8.0, 133.6)], a, r, 0.55, 0.25))
        c = mixed(c, SOFT, 0.7 * smooth(1 - (a / 8.0) ** 2 - ((r - 135) / 2.2) ** 2, 0, 0.4))
        # Soot, wiped off with the back of a hand; an old burn under his right eye.
        for way, wide, k_ in (([(24, 121), (31, 118.6), (37, 118)], 1.7, 0.34), ([(23, 125), (29, 123.6), (34, 123)], 1.0, 0.28), ([(-9, 77), (-2, 75.4), (7, 76)], 1.5, 0.22)):
            c = mixed(c, SOOT, k_ * pen(way, o, r, wide, 0.9))
        c = mixed(c, RGB(0xF8DCCB)[0], 0.7 * pen([(-31, 119), (-27, 122.5), (-25.5, 127)], o, r, 0.8, 0.3))
        return mixed(c, RED, 0.6 * pen([(-31.6, 119.6), (-28, 123.4), (-26.4, 127.4)], o, r, 0.4, 0.3))

    h.model.charts["face"]["paint"] = paint


# ---------------------------------------------------------------- what he wears


def bar(name, pts, r, chart_, w, mat, n=8, flat=1.0):
    """A rod along points, m; `r` one radius or one for each point."""
    p = np.array(pts, float)
    r = np.broadcast_to(np.asarray(r, float), (len(p),))
    d = unit(np.gradient(p, axis=0))
    u = unit(np.cross(d, P(0, 0, 1) if abs(d[0][2]) < 0.8 else P(1, 0, 0)))
    v = np.cross(d, u)
    a = np.linspace(0, math.tau, n + 1)
    q = (p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * u[:, None] + flat * np.sin(a)[None, :, None] * v[:, None])).reshape(-1, 3)
    f = outward(q, quads(n + 1, len(p)), np.repeat(p, n + 1, 0)[quads(n + 1, len(p))].mean(1))
    put(name, q, f, grid_uv(n + 1, len(p)), chart_, w(q), mat, n=normals(q, f), keep=True)


def capped(a, b, r, bevel=0.12):
    """Points and radii of a rod with closed ends."""
    a, b = np.array(a, float), np.array(b, float)
    e = (b - a) * bevel
    return [a, a + e * 0.02, a + e, b - e, b - e * 0.02, b], [r * 0.02, r * 0.82, r, r, r * 0.82, r * 0.02]


def metal(q, tone, lit, low):
    up, sd = q.n[:, 1], q.n[:, 0]
    c = mixed(np.repeat(tone[None], len(up), 0), low, 0.95 * smooth(-up + 0.25 * sd, 0.16, 0.24))
    c = mixed(c, lit, 0.95 * smooth(up - 0.3 * sd, 0.34, 0.42))
    return mixed(c, lit, 0.85 * line(sd + 0.32 + 0.2 * up, 0.07, 0.02) * smooth(up, -0.3, -0.1))


def leather(q, g, seed=0.0, stitch=True):
    """Thick hide: worn light where it bends, burnt by sparks, sewn along its edge. `g`: px from its outline."""
    o, r = off(q.p), row(q.p)
    c = np.repeat(HIDE[None], len(o), 0)
    c = mixed(c, HIDE_LOW, 0.7 * smooth(np.abs(q.n[:, 0]), 0.62, 0.68))
    wave = np.sin(o * 0.09 + seed) * 5 + np.sin(o * 0.21 + 2 * seed) * 3
    c = mixed(c, HIDE_LIT, 0.35 * smooth(np.sin(r * 0.05 + wave * 0.12 + seed), 0.72, 0.8) * (g > 5))
    for i in range(22):  # sparks have been here
        x, y = 62 * math.sin(i * 7.3 + 1), 230 + 470 * ((i * 0.618 + 0.13) % 1)
        d = np.hypot(o - x, (r - y) * 0.9)
        c = mixed(mixed(c, HIDE_DEEP, 0.75 * (1 - smooth(d, 1.6 + i % 3 * 0.5, 2.4 + i % 3 * 0.5))), HIDE_LIT, 0.5 * line(d - 2.9 - i % 3 * 0.5, 0.35, 0.3))
    if stitch:
        c = mixed(c, RGB(0xC79A66)[0], 0.9 * line(g - 5.0, 0.55, 0.3) * (np.sin((o + r) * 1.15) > -0.25))
        c = mixed(c, HIDE_DEEP, 0.8 * line(g - 8.0, 0.35, 0.3))
    return mixed(c, HIDE_DEEP, 1 - smooth(g, 1.0, 1.9))


def bib(w):
    """The apron over chest and belly, straps over both shoulders that cross behind."""
    r, a, t = w.r, np.abs(w.o), w.t
    front = w.back < 0.5
    wide = np.interp(r, [206, 250, 300, 360, 420], [47, 52, 62, 70, 66])
    top = 213 + 0.0016 * a**2
    g = np.minimum(np.minimum(np.minimum(wide - a, r - top), 404 - r), np.minimum((0.42 - w.back) * 40, (0.12 - np.maximum(t, 0)) * 109))

    def paint(q):
        o, r_ = off(q.p), row(q.p)
        c = leather(q, np.minimum(np.interp(r_, [206, 250, 300, 360, 420], [47, 52, 62, 70, 66]) - np.abs(o), r_ - 213 - 0.0016 * o**2))
        # A pocket on the breast with a stub of chalk in it.
        x, y = o - 16, r_ - 268
        e = np.minimum(17 - np.abs(x), 15 - np.abs(y))
        c = mixed(c, HIDE_LOW, 0.5 * smooth(e, 0, 0.6))
        c = mixed(c, HIDE_DEEP, 0.9 * line(e, 0.6, 0.3))
        c = mixed(c, RGB(0xC79A66)[0], 0.9 * line(e - 2.4, 0.4, 0.3) * (np.sin((x + y) * 1.3) > -0.2))
        return c

    w.shell("bib", g, 7.0, (900, 900), paint, "warm", even=True)
    # The straps: a plane over each shoulder, crossing between the shoulder blades.
    z = w.z
    for s, sg in (("L", 1), ("R", -1)):
        o = w.o * sg
        ahead = o - (40 + 0.03 * (r - 200))
        behind = o - (44 - 0.42 * (r - 186))
        d = ahead * (1 - w.back) + behind * w.back
        g = np.where((t < 0.16) & (r < np.where(front, 226, 398)) & (r > 172), 6.6 - np.abs(d), -12)

        def strap(q):
            c = np.repeat(HIDE_LOW[None], len(q.p), 0)
            c = mixed(c, HIDE, 0.8 * smooth(q.n[:, 1], 0.3, 0.4))
            c = mixed(c, RGB(0xB98C5C)[0], 0.8 * line(q.g - 2.2, 0.35, 0.3) * (np.sin((row(q.p) + zed(q.p)) * 1.2) > -0.2))
            return mixed(c, HIDE_DEEP, 1 - smooth(q.g, 0.7, 1.3))

        w.shell("strap" + s, g, 6.2 if sg > 0 else 5.2, (420, 420), strap, "warm", even=True)


def skirt_(w):
    """The apron's lower half: one stiff hide from hip to hip, slit in the middle below, to the shin."""
    nu, nv = 41, 24
    u, k_ = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    r = 392 + (742 - 392) * k_
    table = np.array([[392, 80, 541, 606], [430, 88, 533, 612], [480, 94, 527, 614], [560, 100, 523, 612], [650, 105, 523, 610], [742, 109, 525, 610]], float)
    half, zf, zs = np.moveaxis(curve(table, r.ravel()), -1, 0)
    ang = u.ravel() * math.pi / 2 * 0.97
    o = half * np.sign(ang) * np.abs(np.sin(ang)) ** 0.9
    z = zs - (zs - zf) * np.abs(np.cos(ang)) ** 0.55
    z += (3.2 * k_ * np.sin(u * 7.5 + 0.8)).ravel()
    v = XYZ(o, r.ravel() + (7 * k_ * np.sin(u * 5)).ravel(), z)
    f = outward(v, quads(nu, nv), np.repeat(XYZ(0, 560, 640)[None], len(quads(nu, nv)), 0))
    n = normals(v, f)
    e = np.minimum(np.minimum((1 - np.abs(u)) * 128, (1 - k_) * 330), 99).ravel()

    def paint(q):
        c = leather(q, q.e, 1.7)
        c = mixed(c, HIDE_DEEP, 0.55 * (1 - smooth(row(q.p), 424, 430)))  # the belt's shade
        c = cut_folds(c, off(q.p), row(q.p), [[(-52, 742), (-40, 742), (-34, 620), (-30, 500), (-42, 620)], [(44, 742), (58, 742), (46, 610), (34, 480), (38, 620)], [(-8, 742), (3, 742), (4, 660), (1, 590), (-4, 660)]], HIDE_LOW, 0.8)
        return c

    ww = Weights(rig, len(v))
    down = 0.72 * smooth(r.ravel(), 420, 610)
    left = np.clip(0.5 + o / 70, 0, 1)
    ww.add("Bip_C_Hips", 1 - down).add("Bip_L_UpperLeg", down * left).add("Bip_R_UpperLeg", down * (1 - left))
    ww = ww.done()
    chart("skirt", 900, 1000, paint)
    chart("skirtin", 64, 64, lambda q: np.repeat(HIDE_DEEP[None], len(q.uv), 0))
    put("skirt", v, f, grid_uv(nu, nv), "skirt", ww, "warm", n=n, extra=dict(e=e), keep=500)
    put("skirtin", v - n * 0.004, f[:, ::-1], grid_uv(nu, nv), "skirtin", ww, "liner", n=-n)


def tools(w):
    """What hangs from the belt: a small hammer on his right, tongs and a pouch on his left."""
    hips = w.on("Bip_C_Hips")
    chart("iron", 96, 48, lambda q: metal(q, IRON, IRON_LIT, IRON_LOW))
    chart("brass", 96, 48, lambda q: metal(q, BRASS, BRASS_LIT, BRASS_LOW))
    chart("wood", 48, 96, lambda q: mixed(mixed(np.repeat(RGB(0x8A5E3A)[0][None], len(q.uv), 0), RGB(0x5E3B26)[0], smooth(q.uv[:, 0], 0.5, 0.56)), RGB(0xB98A5A)[0], 0.8 * line(q.uv[:, 0] - 0.2, 0.05, 0.03)))
    chart("pouch", 200, 200, lambda q: mixed(mixed(mixed(np.repeat(HIDE_LOW[None], len(q.p), 0), HIDE, 0.8 * smooth(q.n[:, 1], 0.1, 0.2)), HIDE_DEEP, 0.9 * line(row(q.p) - 446, 0.8)), RGB(0xC79A66)[0], 0.8 * line(row(q.p) - 443, 0.4) * (np.sin(zed(q.p) * 1.4) > -0.2)))
    side = lambda r, d: float(np.interp(r, [400, 440, 500, 600], [84, 92, 97, 100])) + d
    # The hammer hangs head up in its loop.
    x = -side(430, 12)
    p, r = capped(XYZ(x, 404, 604), XYZ(x - 5, 556, 616), 0.0085, 0.05)
    bar("stick", p, r, "wood", hips, "warm")
    p, r = capped(XYZ(x + 0.5, 400, 577), XYZ(x + 0.5, 404, 634), 0.0195, 0.2)
    bar("hammerhead", p, r, "iron", hips, "metal", n=6)
    p, r = capped(XYZ(x + 9, 424, 606), XYZ(x - 9, 424, 606), 0.0165, 0.2)
    bar("loop", p, r, "pouch", hips, "warm")
    x = side(430, 9)
    for i, (z0, z1) in enumerate(((620, 640), (634, 616))):
        bar(f"tongs{i}", [XYZ(x, 396, z0), XYZ(x + 1, 430, (z0 + z1) / 2 + (3 if i else -3)), XYZ(x + 3, 470, z1), XYZ(x + 5, 540, z1 + (4 if i else -4)), XYZ(x + 6, 572, z1 + (-3 if i else 3))], [0.0055, 0.0075, 0.0055, 0.005, 0.004], "iron", hips, "metal", n=6)
    # The pouch: a soft box on the belt, before the tongs.
    a, b = np.meshgrid(np.linspace(0, math.tau, 25), np.linspace(0, math.pi, 13))
    sq = lambda t, e: np.sign(t) * np.abs(t) ** e
    q = np.stack([sq(np.sin(b), 0.6) * sq(np.cos(a), 0.7) * 0.022, sq(np.cos(b), 0.6) * 0.047, sq(np.sin(b), 0.6) * sq(np.sin(a), 0.7) * 0.038], -1).reshape(-1, 3)
    way = math.radians(38)
    q = np.stack([-(q[:, 0] * math.cos(way) + q[:, 2] * math.sin(way)), q[:, 1], -(q[:, 0] * math.sin(way) - q[:, 2] * math.cos(way))], 1)
    c = XYZ(side(446, -12), 452, 556)
    v = c + q
    f = outward(v, quads(25, 13), c)
    f = f[np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-12]
    put("pouch", v, f, grid_uv(25, 13), "pouch", hips(v), "warm", n=normals(v, f), keep=True)


def smith(w):
    outfits.trousers(w, WOOL, WOOL_LOW, low=758)
    outfits.boots(w, (742, 790), DARK, DARK_LOW, DARK_LIT)
    outfits.shirt(w, LINEN, LINEN_LOW, lift=1.6, arm=0.24, top=196)

    def linen(c, q, y, x, fr):
        # Laces over the open throat.
        for y0 in (206, 215, 224):
            c = mixed(c, HIDE_LOW, 0.9 * fr * line(np.abs(y - y0) - 0.25 * x, 0.7, 0.3) * (x < 10))
        c = mixed(c, LINEN_LIT, 0.6 * fr * smooth(1 - ((x - 36) / 14) ** 2 - ((y - 226) / 16) ** 2, 0, 0.3))
        return mixed(c, SOOT, 0.12 * smooth(np.sin(x * 0.12 + y * 0.05) + np.sin(y * 0.11), 1.0, 1.4))

    outfits.sleeves(w, LINEN, LINEN_LOW, LINEN_LIT, LINEN_LOW, [(0.16, 0.8), (0.28, 3.0), (0.38, 3.2), (0.44, 2.4), (0.45, 4.2), (0.52, 4.6), (0.58, 4.2), (0.59, 0.6)], close=0.44, full=0.5)
    outfits.cord(w, LINEN, LINEN_LOW)
    outfits.torso(w, "blouse", [(0, 224), (6, 212), (14, 199), (24, 186), (38, 172)], LINEN, LINEN_LOW, 3.2, "pale", hole=0.34, more=linen, low_=430, thick=1.4)
    bib(w)
    skirt_(w)
    hold = w.hold(k=12)
    # Over the apron: wider than the builder's own girdle.
    was = h.rings
    h.rings = lambda table, *a, **q: was([[t[0], t[1] + 9, t[2] - 11, t[3] + 1] for t in table] if table and len(table[0]) == 4 else table, *a, **q)
    outfits.belt(w, hold, DARK, DARK_LOW, DARK_LIT, BRASS_LOW, buckle=False, wide=1.55)
    h.rings = was
    # Its plate: an anvil in brass.
    zb = 520.0
    prof = [(0.01, 4.2), (0.8, 4.0), (0.9, 5.2), (1.0, 3.6), (1.01, -5)]
    a = np.linspace(0, math.tau, 41)
    sq = lambda t: np.sign(t) * np.abs(t) ** 0.5
    v = np.stack([XYZ(25 * k_ * sq(np.sin(a)), 409 - 19 * k_ * sq(np.cos(a)), zb - q) for k_, q in prof]).reshape(-1, 3)
    ANVIL = [(-14, -7), (9, -7), (15, -4), (8, -1), (4, 1), (4, 4), (9, 8), (-9, 8), (-4, 4), (-4, 1), (-8, -2)]

    def plate(q):
        x, y = off(q.p), row(q.p) - 409
        c = metal(q, BRASS, BRASS_LIT, BRASS_LOW)
        e = np.maximum(np.abs(x) / 25, np.abs(y) / 19)
        c = mixed(c, BRASS_LOW, 0.75 * (e < 0.78))
        c = mixed(c, BRASS_LIT, smooth(inside(ANVIL, x, y), -0.2, 0.3))
        return mixed(c, BRASS_DEEP, 0.9 * line(e - 0.8, 0.018, 0.012))

    chart("plate", 320, 260, plate)
    put("plate", v, outward(v, quads(41, len(prof)), XYZ(0, 409, 560)), np.stack([off(v) / 54 + 0.5, (row(v) - 409) / 42 + 0.5], 1), "plate", w.on("Bip_C_Hips")(v), "metal")
    tools(w)

    def band(q):
        c = mixed(np.repeat(DARK[None], len(q.p), 0), DARK_LIT, 0.7 * smooth(q.n[:, 1], 0.3, 0.38))
        c = mixed(c, DARK_LOW, 0.8 * smooth(-q.n[:, 1], 0.25, 0.33))
        y = (q.arm - 1.70) * 109
        for y0 in (-9, 9):
            c = mixed(mixed(c, INK, line(y - y0, 3.0, 0.4)), HIDE_LIT, line(y - y0, 2.3, 0.3))
        return mixed(c, INK, 1 - smooth(q.g, 0.6, 1.2))

    w.shell("wristband", np.where(w.t > 0, np.minimum(w.t - 1.50, 1.83 - w.t) * 109, -12), 1.7, (600, 600), band, "cool", even=True)


outfits.his_fighter = smith
outfits.hidden = lambda which, r, t: np.where(t < -0.5, r > 222, t < 0.40)

# ---------------------------------------------------------------- the dwarf


NEW = {}


def grown():
    """Where every joint comes to lie."""
    was = {n: np.array(p, float) for n, p in rig.TPOSE.items()}
    for n in rig.NAMES:
        up = rig.PARENT[n]
        NEW[n] = was[n] * P(1, 0, 1) if up is None else NEW[up] + by(up) * (was[n] - was[up])
    for n in NEW:  # he carries his head before him, as people do who look down on hot iron all day
        if n == "Bip_C_Neck" or n == "Bip_C_Head" or n.startswith("Adj_"):
            NEW[n] = NEW[n] - P(0, 0, 0.022 if n == "Bip_C_Neck" else 0.036)
    low = min(NEW[f"Bip_{s}_ToeBase"][1] - by(f"Bip_{s}_ToeBase")[1] * was[f"Bip_{s}_ToeBase"][1] for s in "LR")
    for n in NEW:
        NEW[n] = NEW[n] - P(0, low, 0)
    return was


def by(n):
    last = n.split("_")[-1].rstrip("0123456789")
    while last not in BUILD:
        n = rig.PARENT[n]
        last = n.split("_")[-1].rstrip("0123456789")
    return np.array(BUILD[last], float)


WAS = grown()
print("he stands", round(float(NEW["Bip_C_Head"][1]), 3), "m to the skull's root, hips at", round(float(NEW["Bip_C_Hips"][1]), 3))
HEAD_WAS, HEAD_NOW = rig.POSED["Bip_C_Head"], NEW["Bip_C_Head"]
SMALL = 1 / rig.BEND["Bip_C_Head"][0, 0]
HEAD_BY = by("Bip_C_Head") * SMALL
fin = lambda p: HEAD_NOW + HEAD_BY * (np.asarray(p, float) - HEAD_WAS)  # a point of the head, where it ends up
FXYZ = lambda o, r, z: fin(XYZ(o, r, z))


def into_dwarf(p):
    """A part out of the drawing's stance into the T-pose, and there every point by the bones that hold it."""
    order = rig.NAMES
    A = np.stack([rig.BEND[n] for n in order])
    t = np.stack([rig.POSED[n] - rig.BEND[n] @ WAS[n] for n in order])
    B = np.stack([by(n) for n in order])
    c = np.stack([NEW[n] - by(n) * WAS[n] for n in order])
    ids, ww = p["w"]
    inv = np.linalg.inv((A[ids] * ww[..., None, None]).sum(1))
    v = np.einsum("nij,nj->ni", inv, p["v"] - (t[ids] * ww[..., None]).sum(1))
    n = unit(np.einsum("nij,nj->ni", inv, p["n"]))
    K = (B[ids] * ww[..., None]).sum(1)
    out = v * K + (c[ids] * ww[..., None]).sum(1)
    morph = None if p["morph"] is None else p["morph"] * K[None]
    return out, unit(n / K), morph


# ---------------------------------------------------------------- the beard, on the body he has now


def beard():
    head_ = [p for p in h.model.parts if p["name"] == "face" or p["name"] == "nape"]
    skin_ = np.concatenate([p["v"] for p in head_])
    so, sr, sz = off(skin_), row(skin_), zed(skin_)
    keep_ = (sr > 88) & (sr < 168) & (sz < 624)
    so, sr, sz = so[keep_], sr[keep_], sz[keep_]
    st, sR = np.degrees(np.arctan2(np.abs(so), 600 - sz)), np.hypot(so, 600 - sz)

    def out_(th, r):
        """How far his skin is from the head's middle there, px."""
        th, r = np.broadcast_arrays(np.asarray(th, float), np.asarray(r, float))
        res = np.empty(th.size)
        for i, (a, b) in enumerate(zip(np.abs(th).ravel(), np.clip(r, 96, 160).ravel())):
            d = ((st - a) / 1.3) ** 2 + (sr - b) ** 2
            w = np.exp(-d / 5)
            j = np.argpartition(d, 12)[:12]
            res[i] = (sR[j] * (w[j] + 1e-9)).sum() / (w[j] + 1e-9).sum()
        return res.reshape(th.shape)

    # What of him is under it: shirt, bib, straps, seen from ahead.
    trunk = np.concatenate([into_dwarf(p)[0] for p in h.model.parts if p["name"] in ("blouse", "bib", "strapL", "strapR", "plate", "belt")])
    trunk = trunk[trunk[:, 2] < 0.05]

    def before(p, gap):
        """Points pushed ahead of the chest they would sink into; `gap` m free of it."""
        p = p.copy()
        near_ = np.array([trunk[(np.abs(trunk[:, 0] - q[0]) < 0.022) & (np.abs(trunk[:, 1] - q[1]) < 0.022), 2].min(initial=9.0) for q in p])
        p[:, 2] = np.minimum(p[:, 2], near_ - gap)
        return p

    top = lambda a: np.interp(np.abs(a), [0, 12, 20, 27, 38, 52, 66, 78, 90, 98], [153.5, 152, 146, 138, 131, 124, 115, 106, 98, 93])
    low = lambda a: np.interp(np.abs(a), [0, 14, 30, 50, 66, 82, 98], [240, 235, 222, 206, 190, 168, 138])
    tone = lambda c, n: np.repeat(c[None], n, 0)
    holds = lambda v: (lambda k_: Weights(rig, len(v)).add("Bip_C_Head", 1 - k_).add("Bip_C_UpperChest", k_ + 1e-9).done())(0.62 * smooth(HEAD_NOW[1] - 0.04 - v[:, 1], 0.03, 0.22))

    def lay(name, v, f, uv, chart_, mat, n=None, w=None):
        put(name, v, f, uv, chart_, holds(v) if w is None else w, mat, n=normals(v, f) if n is None else n, extra=dict(there=np.ones(len(v))))

    # The mass: from ear to ear, its rim in points, clumps from the chin down.
    nu, nv = 97, 22
    a = np.linspace(-98, 98, nu)
    t = np.linspace(0, 1, nv - 5)
    lobes = 9.0
    wave = np.abs(np.sin(a / 98 * lobes * math.pi / 2 + 0.35 * np.sin(a * 0.07)))
    R = []
    for i, u in enumerate(t):
        r = top(a) + (low(a) + 13 * wave - 5 - top(a)) * u
        base_ = out_(a, r)
        full = np.interp(u, [0, 0.10, 0.3, 0.62, 0.9, 1], [-1.2, 5.0, 13.0, 21.0, 22.0, 17.0]) * np.interp(np.abs(a), [0, 40, 66, 86, 98], [1, 1.0, 0.85, 0.5, 0.12])
        under = np.clip((r - 164) / 56, 0, 1)
        rad = (base_ + full + (2.6 * wave - 1.2) * smooth(u, 0.05, 0.3)) * (1 - 0.06 * under**1.5)
        R.append(np.stack([rad * np.sin(np.radians(a)), r, 600 - rad * np.cos(np.radians(a)) - 5 * under * np.cos(np.radians(a))], 1))
    last = R[-1]
    for back, up_ in ((0.93, 2), (0.80, 7), (0.62, 15), (0.45, 24), (0.36, 34)):  # its underside, back to the throat
        R.append(np.stack([last[:, 0] * back, last[:, 1] - up_, 600 - (600 - last[:, 2]) * back], 1))
    q = np.stack(R)
    v = before(FXYZ(q[..., 0], q[..., 1], q[..., 2]).reshape(-1, 3), 0.004)
    g = v.reshape(nv, nu, 3)
    for _ in range(2):
        g[6:-1, 1:-1] = (g[6:-1, :-2] + 2 * g[6:-1, 1:-1] + g[6:-1, 2:]) / 4
    f = outward(v, quads(nu, nv), np.repeat(FXYZ(0, 150, 600)[None], len(quads(nu, nv)), 0))

    def mass(q):
        u, y = q.uv[:, 0], q.uv[:, 1] * (nv - 1) / (nv - 6)
        a_ = (u * 2 - 1) * 98
        ph = a_ / 98 * lobes * math.pi / 2 + 0.35 * np.sin(a_ * 0.07)
        dip = np.abs(np.sin(ph))
        c = tone(h.HAIR, len(u))
        side = np.sin(2 * ph + 0.4 * np.sin(y * 7))
        c = mixed(c, h.HAIR_LIT, 0.9 * smooth(side, 0.25, 0.34) * smooth(y, 0.12, 0.3))
        c = mixed(c, h.HAIR_LOW, 0.9 * smooth(-side, 0.45, 0.54))
        c = mixed(c, h.HAIR_LOW, 0.9 * (1 - smooth(y - 0.02 - 0.06 * np.abs(np.sin(ph * 3)), -0.02, 0.02)))
        c = mixed(c, h.STRAND, 0.9 * (1 - smooth(dip, 0.05, 0.13)) * smooth(y, 0.10, 0.3))
        c = mixed(c, h.STRAND, 0.55 * (np.abs(np.sin(ph * 2.5 + 0.5 * np.sin(y * 5))) < 0.07) * smooth(y, 0.25, 0.5))
        c = mixed(c, h.UNDER, smooth(y, 1.0, 1.04))
        return c

    chart("beard", 1100, 420, mass)
    lay("beard", v, f, grid_uv(nu, nv), "beard", "hair")

    def strands(seed, grey=0.0):
        rnd = np.random.default_rng(seed)
        ph, much = rnd.uniform(0, 6.3), rnd.uniform(0.28, 0.4)
        lit_, mid_, low_ = (mixed(x, y, grey) for x, y in ((h.HAIR_LIT, RGB(0xF1E3D2)[0]), (h.HAIR, RGB(0xCDB6A2)[0]), (h.HAIR_LOW, RGB(0x8A6B5E)[0])))

        def paint(q):
            u, t_ = q.uv[:, 0], q.uv[:, 1]
            b = np.abs(u * 2 - 1)  # 0: its back, turned to us
            wv = 0.05 * np.sin(t_ * 9 + ph) + 0.03 * np.sin(t_ * 21 + ph)
            c = tone(mid_, len(u))
            x = (u + 0.5) % 1
            c = mixed(c, lit_, 0.95 * smooth(x + wv, 0.40, 0.44) * (1 - smooth(x + wv, 0.60, 0.64)))
            c = mixed(c, low_, 0.95 * smooth(b * 0 + np.abs(x - 0.42) + wv, much, much + 0.04))
            c = mixed(c, h.STRAND, 0.75 * (np.abs(x - 0.52 - 0.04 * np.sin(t_ * 6 + ph)) < 0.014) * smooth(t_, 0.15, 0.3) * (1 - smooth(t_, 0.75, 0.95)))
            return mixed(c, h.STRAND, 0.85 * smooth(np.abs(x - 0.5), 0.38, 0.44))

        return paint

    def clump(name, pts, seed, nv=22, nu=12, free=0.004, grey=0.0, w=None, size=(110, 260), away=(0, 150, 640)):
        q = np.array(pts, float)
        v, f, uv, _t = tress(FXYZ, pts, away, nu, nv)
        if free is not None:
            g = v.reshape(nv, nu + 1, 3)
            mid = g[:, :-1].mean(1)
            deep = np.array([(m[2] - s_[:, 2].min()) for m, s_ in zip(mid, g)])
            to = before(mid, free + deep * 0.55)
            v = (g + (to - mid)[:, None]).reshape(-1, 3)
        chart(name, *size, strands(seed, grey))
        lay(name, v, f, uv, name, "hair", w=w)
        return v

    at = lambda a_, r, d: (float((out_(a_, r) + d) * math.sin(math.radians(a_)) * np.sign(1)), r, float(600 - (out_(a_, r) + d) * math.cos(math.radians(a_))))
    head_only = lambda n: Weights(rig, n).add("Bip_C_Head", 1.0).done()
    # Over the mass: a few broad clumps, no two alike.
    for i, (a0, a1, r0, r1, wide) in enumerate(((-88, -78, 97, 168, 6), (88, 78, 97, 166, 6), (-71, -56, 112, 204, 8.5), (-50, -36, 138, 226, 9.5), (-32, -23, 150, 240, 9.5), (-11, -10, 158, 250, 10), (12, 9, 158, 247, 9.5), (33, 24, 150, 242, 9.5), (51, 38, 138, 222, 9.5), (72, 57, 112, 206, 8.5))):
        way = []
        for t_ in np.linspace(0, 1, 6):
            r_ = r0 + (r1 - r0) * t_
            under = max((r_ - 164) / 56, 0)
            o_, _r, z_ = at(a0 + (a1 - a0) * t_, r_, float(np.interp(t_, [0, 0.2, 0.45, 0.8, 1], [0.0, 9.0, 18.5, 24.0, 19.0])) * float(np.interp(abs(a0), [68, 88], [1, 0.4])))
            way.append((o_ * (1 - 0.05 * min(under, 1.3)), r_, z_ + 2.0 * under, wide * (0.12, 0.7, 1, 0.95, 0.65, 0.04)[int(round(t_ * 5))], 4.2 * (0.12, 0.7, 1, 1, 0.7, 0.05)[int(round(t_ * 5))]))
        clump(f"beardlock{i}", way, 20 + i)

    # The moustache: two wings that hang past the mouth and turn up at their ends.
    for s, sg in (("L", 1), ("R", -1)):
        zf = lambda o_, r_: 600 - math.sqrt(max(float(out_(math.degrees(math.atan2(abs(o_), 46)), r_)) ** 2 - o_**2, 1))
        one = [(1.0, 137.2, 3.0, 3.0, 4), (8, 138, 5.8, 5.0, 7), (17, 142.4, 7.0, 6.0, 11), (25, 152, 7.0, 5.8, 17), (30.5, 168, 6.2, 5.2, 22.5), (33, 185, 4.8, 4.2, 26), (33, 200, 2.8, 2.6, 27), (31, 212, 0.3, 0.3, 26)]
        clump("moustache" + s, [(sg * o_, r_, zf(min(o_, 34), min(r_, 156)) - d, w_, t_) for o_, r_, w_, t_, d in one], 40 + sg, nv=30, free=None, w=None)
        two = [(2.5, 136, 1.6, 2.0, 7), (11, 138.0, 3.6, 3.2, 11), (20, 145, 4.2, 3.6, 16), (26, 158, 3.6, 3.2, 22), (28, 174, 2.2, 2.2, 26), (27, 188, 0.3, 0.3, 27)]
        clump("moustacheb" + s, [(sg * o_, r_, zf(min(o_, 34), min(r_, 156)) - d, w_, t_) for o_, r_, w_, t_, d in two], 44 + sg, nv=22, free=None)

    # Three plaits, each held by rings.
    def ring(name, c, d, rx, rz, tall):
        prof = [(0.80, -1.0), (1.0, -1.0), (1.12, -0.82), (1.02, -0.55), (1.05, 0.0), (1.02, 0.55), (1.12, 0.82), (1.0, 1.0), (0.80, 1.0)]
        a_ = np.linspace(0, math.tau, 21)
        d = unit(d)
        x = unit(np.cross(d, P(0, 0, 1)))
        z = np.cross(d, x)
        v = np.concatenate([c + d * tall * y + k_ * (rx * np.cos(a_)[:, None] * x + rz * np.sin(a_)[:, None] * z) for k_, y in prof])
        f = outward(v, quads(21, len(prof)), np.repeat(c + d * tall * np.array([y for _k, y in prof])[:, None], 21, 0)[quads(21, len(prof))].mean(1))

        def rune(q):
            c_ = metal(q, BRASS, BRASS_LIT, BRASS_LOW)
            y, u = q.uv[:, 1], q.uv[:, 0] * 10 % 1
            on = (y > 0.36) & (y < 0.64)
            return mixed(c_, BRASS_DEEP, 0.95 * on * np.maximum(np.abs(u - 0.5) < 0.08, np.abs(u - 0.5 - (y - 0.5) * 1.6) < 0.08))

        chart("beardring", 260, 90, rune)
        lay(name, v, f, grid_uv(21, len(prof)), "beardring", "metal")

    def plait(name, line_, size, turns, seed, grey=0.0):
        """Three strands over and under each other along `line_` (off, row, z); under the last ring a tuft."""
        q = np.array(line_, float)
        n = 46
        t_ = np.linspace(0, 1, n)
        mid = curve(np.concatenate([np.linspace(0, 1, len(q))[:, None], q], 1), t_)
        pm = FXYZ(mid[:, 0], mid[:, 1], mid[:, 2])
        thick = size * np.interp(t_, [0, 0.15, 0.7, 1], [0.95, 1.1, 0.95, 0.72])
        unit_px = S * HEAD_BY[0]
        pm = before(pm, 0.006) - P(0, 0, 1) * (thick * 0.95 * unit_px)[:, None]
        pm[1:-1] = (pm[:-2] + 2 * pm[1:-1] + pm[2:]) / 4
        d = unit(np.gradient(pm, axis=0))
        x = unit(np.cross(d, P(0, 0, 1)))
        z = np.cross(x, d)
        z = np.where(z[:, 2:3] > 0, -z, z)  # toward whoever looks at him
        for j in range(3):
            ph = t_ * turns * math.tau + j * math.tau / 3
            c = pm + (x * (np.sin(ph) * thick * 0.62)[:, None] + z * (np.sin(2 * ph) * thick * 0.42)[:, None]) * unit_px
            T = unit(np.gradient(c, axis=0))
            B = unit(np.cross(T, z))
            N = np.cross(B, T)
            N = np.where((N * z).sum(1, keepdims=True) < 0, -N, N)
            b = np.linspace(0, math.tau, 11)
            v = (c[:, None] + unit_px * ((thick * 0.62)[:, None, None] * np.sin(b)[None, :, None] * B[:, None] + (thick * 0.50)[:, None, None] * np.cos(b)[None, :, None] * N[:, None])).reshape(-1, 3)
            f = outward(v, quads(11, n), np.repeat(c, 11, 0)[quads(11, n)].mean(1))
            chart(f"{name}{j}", 100, 380, strands(seed + j, grey))
            lay(f"{name}{j}", v, f, grid_uv(11, n), f"{name}{j}", "hair")
        ring(name + "ringa", pm[1], d[1], thick[1] * 1.22 * unit_px, thick[1] * 1.12 * unit_px, size * 0.62 * unit_px)
        ring(name + "ringb", pm[-1], d[-1], thick[-1] * 1.28 * unit_px, thick[-1] * 1.18 * unit_px, size * 0.55 * unit_px)
        end, dn = pm[-1], d[-1]
        for j, (sx, long_) in enumerate(((0, 2.9), (-0.42, 2.3), (0.42, 2.4))):
            s_ = np.linspace(0, 1, 12)
            c = end + dn * (s_ * long_ * size * unit_px)[:, None] + x[-1] * (sx * size * unit_px * np.sin(s_ * 2.2))[:, None]
            r_ = size * unit_px * np.interp(s_, [0, 0.35, 0.7, 1], [0.5, 0.82, 0.6, 0.02]) * (0.8 if j else 1)
            b = np.linspace(0, math.tau, 11)
            v = (c[:, None] + r_[:, None, None] * (np.sin(b)[None, :, None] * x[-1] + 0.72 * np.cos(b)[None, :, None] * z[-1])).reshape(-1, 3)
            f = outward(v, quads(11, 12), np.repeat(c, 11, 0)[quads(11, 12)].mean(1))
            chart(f"{name}tuft{j}", 90, 120, strands(seed + 7 + j, grey))
            lay(f"{name}tuft{j}", v, f, grid_uv(11, 12), f"{name}tuft{j}", "hair")

    plait("plaitm", [(0, 236, 530), (0.5, 254, 530), (0, 272, 532), (-0.5, 288, 534), (0, 304, 536)], 11.5, 1.6, 60)
    plait("plaitl", [(31, 214, 540), (35, 230, 540), (37, 250, 542), (37, 272, 545)], 8.4, 1.6, 70, 0.12)
    plait("plaitr", [(-31, 214, 540), (-35, 230, 540), (-37, 250, 542), (-37, 272, 545)], 8.4, 1.6, 80, 0.12)


def colliders():
    return [("Bip_C_UpperChest", [P(0, 0.02, 0.0)], 0.16), ("Bip_C_Hips", [P(0, 0, 0)], 0.16)]


if __name__ == "__main__":
    k.CAPE = [[200, 60, 640, 640], [700, 60, 690, 690]]
    bv, bw, arm = h.seaside()
    h.face()
    k.jaw()
    k.moods()
    nose_and_years()
    h.hair()
    k.combed()
    chart("inside", 64, 64, lambda q: np.repeat(h.HAIR_LOW[None], len(q.uv), 0))
    h.collars(bv, bw, arm)
    beard()
    named = lambda n, **q: dict(name=f"Smith_Painted_{n}", **q)
    cloth_ = lambda n, *q: named(n + "_CLOTH", shade=q, outline=True)
    mats = dict(outfits.materials("Smith"), pale=cloth_("Pale", 0.84, 0.82, 0.86), warm=cloth_("Hide", 0.76, 0.70, 0.72), cool=cloth_("Band", 0.76, 0.72, 0.76), metal=cloth_("Brass", 0.80, 0.72, 0.66), gold=cloth_("Gold", 0.80, 0.72, 0.66), face=named("Face_SKIN", shade=(0.985, 0.93, 0.91), outline=True), eye=named("Eye_FACE"), flesh=named("Flesh_FACE"), lash=named("Lash_FACE", blend="blend"),
                cloth=cloth_("Cloth", 0.84, 0.84, 0.90), skin=named("Skin_SKIN", shade=h.SHADE["skin"], outline=True), hair=named("HAIR", shade=(0.84, 0.78, 0.80), outline=True), under=named("Under_HAIR", shade=(0.80, 0.74, 0.76)), liner=named("Liner_CLOTH", shade=(0.74, 0.70, 0.72)))
    used = {p["material"] for p in h.model.parts}
    assert used <= set(mats), used - set(mats)
    # Painted while he still stands as he was drawn, then built as he is.
    sheet = h.model.bake()
    h.model.bake = lambda: sheet
    for p in h.model.parts:
        if "there" not in p["extra"]:
            p["v"], p["n"], p["morph"] = into_dwarf(p)
    for n in rig.NAMES:
        rig.TPOSE[n] = rig.POSED[n] = NEW[n]
        rig.BEND[n] = np.eye(3)
    all_ = np.concatenate([p["v"] for p in h.model.parts])
    print("height", all_[:, 1].max().round(3), "lowest", all_[:, 1].min().round(3))
    h.model.write(OUT, "Borin Emberhand", {n: m for n, m in mats.items() if n in used}, {}, colliders())
    print("triangles, unpacked:", sum(len(p["f"]) for p in h.model.parts))
