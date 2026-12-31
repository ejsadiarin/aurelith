"""Sebastian, the king's advisor (#276): an old man in a butler's black tailcoat, grey waistcoat, white gloves and gold spectacles.

    python3 assets-src/characters/sebastian.py .cache/sebastian.vrm            # about 12 s

He stands on the king's file as the king stands on Elian's: the same builder, jaw and combed hair. What makes him another man is in
OTHER; what he wears is in this file. Numbers count in px of Elian's sheet: `row` down from the crown, `off` from the middle (+ his left).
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
    ('"(996.0, 2.03, 610.0) if BASE"', '"(996.0, 1.90, 610.0) if BASE"'),  # 1.86 m, upright
    ('"SMALL = 0.915"', '"SMALL = 0.945"'),
    ("RGB(0x24160F, 0x7E5426, 0xB5843C, 0xDDB769, 0xF9EBBE)", "RGB(0x1A2028, 0x44566A, 0x6E8598, 0x9DB4C2, 0xDCE8EE)"),  # grey eyes
    ("""    ("* (1 - smooth(x, 15.4, 16.8))", "* (1 - smooth(x, 15.4, 16.8)) * (1 - (q.sg > 0) * (1 - smooth(np.abs(x + 0.6 - 0.24 * (y + 10)), 0.8, 1.15)))"),  # the scar parts his left brow\n""", ""),
    ("[1, 1.05, 1.085, 1.075, 1.04, 1.02, 1.0, 1]", "[1, 0.97, 0.95, 0.94, 0.96, 0.98, 1.0, 1]"),  # slight
    ("RGB(0xE9E9F0, 0xFCFCFD, 0xA6A7BD, 0xFFFFFF, 0x55566C, 0x8C8DA4)", "RGB(0xC9CBD3, 0xE6E7EC, 0x868A9B, 0xF4F5F8, 0x474A5A, 0x6E7285)"),  # silver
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
from kit import P, RGB, Weights, grid_uv, line, mixed, normals, outward, pen, quads, smooth, unit

XYZ, S, rig, put, chart = h.XYZ, h.S, h.rig, h.put, h.chart
row, off = h.row, h.off

COAT, COAT_LOW, COAT_LIT, SATIN = RGB(0x23222B, 0x15141B, 0x363541, 0x474553)
VEST, VEST_LOW, VEST_LIT = RGB(0x6A6E7D, 0x4A4D5C, 0x868A99)
LINEN, LINEN_LOW = RGB(0xF7F5F2, 0xC9C8D6)
WINE, WINE_LOW = RGB(0x7E1E30, 0x521020)
GOLD, GOLD_LIT, GOLD_LOW = RGB(0xDDAE55, 0xFFE9A8, 0x9A6A2E)
INK = h.INK

# ---------------------------------------------------------------- hair: the king's, every loose strand combed in

for name in [n for n in h.LOCKS if n[:2] in ("f_", "w_")]:
    del h.LOCKS[name]
h.FRINGE = h.FRINGE[-1:]
for s, sg in (("L", 1), ("R", -1)):  # a trimmed moustache, two halves
    h.at_("nape_mo" + s, 3.6, (sg * 0.6, 135.4, 545.6), (sg * 5, 136.4, 546.4), (sg * 10.5, 138.8, 549.6), (sg * 15.6, 142.0, 554.6), (sg * 18.8, 144.6, 559.4), peak=0.42)


def age():
    """Seventy, and kind: laughter at the corners of the eyes, a fold from the nose to the mouth, thin lines on the brow."""
    was = h.model.charts["face"]["paint"]
    RED, SOFT = RGB(0xB07A6A, 0xD9A997)

    def paint(q):
        c = was(q)
        o, r = np.abs(off(q.p)), row(q.p)
        x, y = o - h.EYE[0], r - h.EYE[1]
        for way, wide, much in (([(-13.4, 17), (-9.6, 21.6), (-3.6, 27), (-1.2, 33)], 0.62, 0.75),  # nose to mouth
                                ([(-11, 8.2), (-3, 10.8), (6, 9.6)], 0.5, 0.55),  # under the eye
                                ([(19.2, -2), (25, -5.4)], 0.45, 0.6), ([(19.8, 1.2), (26, 1.6)], 0.45, 0.6), ([(18.8, 4.2), (24, 7.8)], 0.42, 0.5),
                                ([(-19, -28.5), (-8, -29.8), (6, -28)], 0.45, 0.45), ([(-17, -35), (-6, -36)], 0.42, 0.4)):
            c = mixed(c, SOFT[0] if SOFT.ndim > 1 else SOFT, 0.35 * much * pen(way, x, y, wide * 2.6, 0.8))
            c = mixed(c, RED[0] if RED.ndim > 1 else RED, much * pen(way, x, y, wide, 0.25))
        return c

    h.model.charts["face"]["paint"] = paint


def wire(name, pts, r, w, closed=False, n=7):
    """Gold wire along points, m."""
    p = np.array(pts, float)
    d = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else np.gradient(p, axis=0)
    d = unit(d)
    u = unit(np.cross(d, np.where(np.abs(d[:, 1:2]) < 0.8, P(0, 1, 0), P(1, 0, 0))))
    v = np.cross(d, u)
    a = np.linspace(0, math.tau, n + 1)
    q = p[:, None] + r * (np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * v[:, None])
    if closed:
        q = np.concatenate([q, q[:1]])
    f = quads(n + 1, len(q))
    mid = np.concatenate([p, p[:1]]) if closed else p
    flat = q.reshape(-1, 3)
    f = outward(flat, f, np.repeat(mid, n + 1, 0)[f].mean(1))
    put(name, flat, f, grid_uv(n + 1, len(q)), "gilt", w(flat), "ivory", n=normals(flat, f), keep=True)


def spectacles():
    """Thin gold frames, a little low on the nose, with a chain's loop to each ear."""
    chart("gilt", 96, 48, lambda q: mixed(mixed(np.repeat(GOLD[None] if GOLD.ndim == 1 else GOLD, len(q.uv), 0), GOLD_LIT, 0.8 * line(q.uv[:, 0] - 0.3, 0.08, 0.05)), GOLD_LOW, 0.7 * line(q.uv[:, 0] - 0.75, 0.12, 0.05)))
    head = lambda p: Weights(rig, len(p)).add("Bip_C_Head", 1.0).done()
    a = np.linspace(0, math.tau, 41)[:-1]
    e, top = (h.EYE[0], h.EYE[1] + 2.2), None
    depth = lambda o: 543.6 + 0.0155 * o * o  # they follow the face round
    at = lambda o, r: h.tall(np.array([[o, r, depth(o)]], float))[0]
    for s, sg in (("L", 1), ("R", -1)):
        ringed = [XYZ(*at(sg * (e[0] + 14.6 * math.cos(t)), e[1] + 11.6 * math.sin(t) * (1.0 if math.sin(t) > 0 else 0.86))) for t in a]
        wire("rim" + s, ringed, 0.00085, head, closed=True)
        side = [(sg * (e[0] + 14.4), e[1] - 2.5, depth(e[0] + 14.4)), (sg * 41.5, e[1] - 3.2, 563), (sg * 46.5, e[1] - 2.6, 580), (sg * 48.6, e[1] - 1, 600), (sg * 49.4, e[1] + 4, 612)]
        wire("temple" + s, [XYZ(*h.tall(np.array([q], float))[0]) for q in side], 0.0008, head)
    wire("bridge", [XYZ(*at(o, e[1] - 2.4 - 2.4 * math.cos(o / 6.2 * math.pi / 2))) for o in np.linspace(-6.2, 6.2, 9)], 0.0009, head)


# ---------------------------------------------------------------- his clothes


def lapels(w):
    """Satin facings laid on the coat from the nape to the waist, a notch where collar and lapel meet."""
    own = w.arm < 0.05
    v, o, r = w.v[own], np.abs(off(w.v[own])), row(w.v[own])
    z = h.zed(v)

    def ground(o0, r0):
        m = (np.abs(o - o0) < 9) & (np.abs(r - r0) < 11)
        return float(np.min(z[m])) if m.any() else 600.0

    #       row, inner edge, outer edge
    EDGE = np.array([(186, 36, 46), (199, 38.5, 54), (209, 40, 59), (211, 40, 53), (217, 41, 62), (236, 42, 62), (272, 41, 57), (311, 38, 50), (357, 25.5, 33.5), (394, 15, 19)], float)
    rows = np.concatenate([np.linspace(186, 209, 7), [211, 217], np.linspace(226, 394, 18)])
    NU = 6

    def paint(q):
        u, y = q.uv[:, 0], 186 + q.uv[:, 1] * 208
        c = mixed(np.repeat(SATIN[None], len(u), 0), COAT_LIT, 0.8 * smooth(u + 0.12 * np.sin(y * 0.05), 0.55, 0.62))
        c = mixed(c, VEST_LIT, 0.35 * line(u - 0.3 - 0.0006 * (y - 260), 0.05, 0.03) * smooth(y, 215, 235))
        c = mixed(c, INK, 0.9 * line(y - 210.5, 0.9) * (u > 0.35))
        return mixed(c, INK, smooth(np.abs(2 * u - 1), 0.90, 0.95) * 0.75)

    chart("lapel", 160, 700, paint)
    for s, sg in (("L", 1), ("R", -1)):
        g = np.array([[ground(a + (b - a) * u, y) for u in np.linspace(0, 1, NU)] for y in rows for a, b in [(np.interp(y, EDGE[:, 0], EDGE[:, 1]), np.interp(y, EDGE[:, 0], EDGE[:, 2]))]])
        for _ in range(3):
            g[1:-1] = (g[:-2] + 2 * g[1:-1] + g[2:]) / 4
        x = np.array([[np.interp(y, EDGE[:, 0], EDGE[:, 1]) * (1 - u) + np.interp(y, EDGE[:, 0], EDGE[:, 2]) * u for u in np.linspace(0, 1, NU)] for y in rows])
        out = np.array([7.6, 10.0, 12.0, 13.4, 14.2, 11.6])
        v_ = XYZ((sg * x).ravel(), np.repeat(rows, NU), (g - out).ravel())
        f = quads(NU, len(rows))
        f = outward(v_, f, np.repeat(XYZ(0, 270, 610)[None], len(f), 0))
        uv = np.stack([np.tile(np.linspace(0, 1, NU), len(rows)), np.repeat((rows - 186) / 208, NU)], 1)
        put("lapel" + s, v_, f, uv, "lapel", w.hold(k=10)(v_), "cool", n=normals(v_, f), keep=True)


def butler(w):
    outfits.trousers(w, COAT_LIT, COAT, low=902)
    outfits.boots(w, None, COAT, COAT_LOW, SATIN, top=884, point=0.3)
    outfits.shirt(w, LINEN, LINEN_LOW, lift=1.4, arm=0.30)

    def buttons(c, q, y, x, fr):
        c = mixed(c, INK, 0.75 * fr * line(x - 0.0, 0.4))
        c = mixed(c, VEST_LIT, 0.3 * fr * (np.floor(x / 5.5) % 2 == 0))
        side = np.where(off(q.p) > 0, 1.0, -1.0) * x
        for y0 in (256, 276, 296, 316, 336):
            d = np.hypot(side - 4.6, y - y0)
            c = mixed(mixed(c, INK, fr * (1 - smooth(d, 2.7, 3.1))), GOLD, fr * (1 - smooth(d, 2.0, 2.4)))
        # The watch's chain, from a button to its pocket.
        chain = np.abs(y - (300 + 13 * np.sin(np.clip((side - 5) / 34, 0, 1) * math.pi)))
        c = mixed(c, GOLD, fr * (side > 5) * (side < 39) * (1 - smooth(chain, 0.7, 1.2)) * (0.45 + 0.55 * (np.floor(side / 1.8) % 2)))
        pocket = np.maximum(np.abs(np.abs(x) - 40) - 9, np.abs(y - 300) - 1.2)
        return mixed(c, VEST_LOW, 0.9 * fr * (1 - smooth(pocket, 0.2, 0.6)))

    outfits.cord(w, COAT, COAT_LOW)
    outfits.torso(w, "vest", [(0, 236), (6, 226), (14, 208), (24, 186), (36, 168)], VEST, VEST_LOW, 2.5, "cool", hole=0.08, more=buttons, thick=0.9)

    def front(c, q, y, x, fr):
        left = off(q.p) > 0
        cloth_ = np.maximum(np.abs(x - 58) - 7, np.abs(y - 238 + (x - 58) * 0.12) - 1.8)
        return mixed(c, LINEN, fr * left * (1 - smooth(cloth_, 0.2, 0.6)))

    outfits.sleeves(w, COAT, COAT_LOW, LINEN, LINEN_LOW, [(0.24, 0.6), (0.42, 3.8), (0.55, 3.4), (0.8, 2.8), (1.1, 2.8), (1.4, 3.2), (1.72, 3.8), (1.78, 3.0), (1.90, 2.0)], close=1.775, full=0.12, mat="cool", bands=((1.70, 0.006, GOLD),))
    outfits.torso(w, "coat", [(0, 372), (13, 352), (19, 330), (27, 296), (32, 262), (34, 220), (37, 168)], COAT, COAT_LOW, 4.2, "cool", hole=0.50, more=front, thick=1.2)
    lapels(w)
    # Cut away before, to the hollow of the knee behind.
    outfits.tails(w, COAT, COAT_LOW, COAT_LIT, COAT_LIT, COAT, hem=760, longer=lambda q: 10 - 180 * (1 - smooth(q, 0.12, 0.72)), inside=WINE_LOW, amp=2.6, mat="cool", border=3.0,
                  paint_more=lambda c, q, x, y, e: mixed(c, COAT, 1 - smooth(y, 376, 384)))
    outfits.collar(w, "collar", LINEN, LINEN_LOW, LINEN, ((199, 184), (168, 160)), out=(1.6, 2.4))

    def scarf(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = mixed(np.repeat(WINE[None], len(x), 0), WINE_LOW, 0.8 * smooth(np.sin(x * 9 + 3 * y), 0.25, 0.4))
        return mixed(c, INK, smooth(np.abs(x), 0.9, 0.96) * 0.7)

    chart("cravat", 160, 220, scarf)
    hold = w.on("Bip_C_UpperChest")
    for s, sg in (("L", 1), ("R", -1)):
        w.strip("cravat" + s, [(sg * 1.5, 182, 556), (sg * 3.0, 196, 547.5), (sg * 5.0, 210, 542), (sg * 5.5, 226, 540.5), (sg * 4.5, 243, 541.5)], (3.2, 6.2, 8.0, 8.6, 5.0), "cravat", hold)
    w.gem("pin", (0, 199, 543.5), (0, 0, -1), 4.2, 5.2, hold)

    def glove(q):
        c = mixed(np.repeat(LINEN[None], len(q.p), 0), LINEN_LOW, 0.8 * smooth(-q.n[:, 1], 0.2, 0.32))
        return mixed(c, LINEN_LOW, 0.7 * line((q.arm - 1.93) * 109, 0.7))

    w.shell("glove", np.where(w.t > 0, (w.t - 1.86) * 109, -12), 1.0, (900, 900), glove, "cloth", even=True)


outfits.his_fighter = butler
outfits.hidden = lambda which, r, t: np.where(t < -0.5, r > 196, True)

if __name__ == "__main__":
    k.CAPE = [[200, 60, 640, 640], [700, 60, 690, 690]]
    bv, bw, arm = h.seaside()
    h.face()
    k.jaw()
    k.moods()
    age()
    h.hair()
    k.combed()
    chart("inside", 64, 64, lambda q: np.repeat(h.HAIR_LOW[None], len(q.uv), 0))
    h.collars(bv, bw, arm)
    spectacles()
    col = k.colliders()[:6]
    named = lambda n, **q: dict(name=f"Seb_Painted_{n}", **q)
    cloth_ = lambda n, *q: named(n + "_CLOTH", shade=q, outline=True)
    mats = dict(outfits.materials("Seb"), pale=cloth_("Pale", 0.84, 0.84, 0.90), metal=cloth_("Brass", 0.80, 0.72, 0.66), gold=cloth_("Gold", 0.80, 0.72, 0.66), face=named("Face_SKIN", shade=(0.985, 0.93, 0.91), outline=True), eye=named("Eye_FACE"), flesh=named("Flesh_FACE"), lash=named("Lash_FACE", blend="blend"),
                cloth=cloth_("Cloth", 0.84, 0.84, 0.90), ivory=named("Wire_CLOTH", shade=(0.80, 0.72, 0.66)), skin=named("Skin_SKIN", shade=h.SHADE["skin"], outline=True), hair=named("HAIR", shade=(0.84, 0.83, 0.89), outline=True), under=named("Under_HAIR", shade=(0.80, 0.80, 0.86)), liner=named("Liner_CLOTH", shade=(0.74, 0.74, 0.80)))
    has = lambda pre: any(n.startswith("Sec_" + pre) for n in rig.NAMES)
    springs = {n: q for n, q in dict(Coat_=(1.6, 0.25, 0.45, 0.012, [2, 3, 4, 5])).items() if has(n)}
    used = {p["material"] for p in h.model.parts}
    assert used <= set(mats), used - set(mats)
    h.model.write(OUT, "Sebastian", {n: m for n, m in mats.items() if n in used}, springs, col)
    print("triangles, unpacked:", sum(len(p["f"]) for p in h.model.parts))
