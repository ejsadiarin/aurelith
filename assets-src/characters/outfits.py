"""What the creator's heroes may wear (#155), over the base bodies: python3 assets-src/characters/seraphine.py <sheets> <out.vrm> --base --wear <traveller>

New designs, nobody's costume. Each garment is a part of its own (blouse, vest, skirts, belt, scarf, boots), so that its edges are geometry;
the skin under them is left out. `h` is the module of the builder: its tables, scale and pens. Everything counts in px of its sheet.
"""
import math
import os

import numpy as np

from kit import P, Weights, calm, curve, cut_along, cut_folds, ease, grid_uv, line, mixed, near, normals, outward, pen, quads, smooth, unit
from wardrobe import RGB, Tailor


BACK = []  # the colliders a hanging scarf's end lies on


def colliders(h, have, him):
    """Large rounds just under a hanging scarf's end, or it sinks into the back of whoever leans forward."""
    BACK.clear()
    if not any(n.startswith("Sec_Scarf_") for n in h.rig.NAMES):
        return []
    way, big, out = HANGS[him], 60, []
    for r in np.arange(way[1][1] + 14, way[-1][1] + 20, 24):
        bone = "Bip_C_UpperChest" if r < 315 else "Bip_C_Spine" if r < 390 else "Bip_C_Hips"
        z = np.interp(r, way[:, 1], way[:, 2]) - 0.014 / h.S - 2 - big
        BACK.append(len(have) + len(out))
        out.append((bone, [h.XYZ(np.interp(r, way[:, 1], way[:, 0]), r, z) - h.rig.TPOSE[bone]], big * h.S))
    return out


def springs(rig, **more):
    """stiffness, gravity, drag, radius, what it lies on: only for the chains this outfit brought."""
    all_ = dict(Scarf=(0.7, 0.35, 0.4, 0.014, [0, 1, *BACK]), Sleeve=(0.7, 0.4, 0.4, 0.012, [1, 2, 3]), **more)
    return {k: v for k, v in all_.items() if any(n.startswith("Sec_" + k) for n in rig.NAMES)}


def materials(who):
    """A shade for warm cloth and hide, another for cool cloth: the shared one turns brown into violet."""
    one = lambda n, *q: dict(name=f"{who}_Painted_{n}_CLOTH", shade=q, outline=True)
    return dict(warm=one("Warm", 0.84, 0.72, 0.72), cool=one("Cool", 0.70, 0.74, 0.82), **(dict(steel=one("Steel", 0.78, 0.78, 0.86)) if who == "Ser" else dict(pale=one("Pale", 0.88, 0.82, 0.86))))


# Designs are drawn once, in her rows; on him they lie at the same places of the body.
ROWS = np.array([(100, 110), (168, 184), (180, 192), (205, 216), (262, 272), (290, 305), (325, 350), (352, 400), (370, 420), (420, 462), (440, 470), (484, 508), (660, 690), (876, 895), (976, 996)], float)
#        row, half width: her trunk and his jacket, to scale what is drawn across
HERS = np.array([(168, 60), (190, 62), (206, 73.5), (235, 66.5), (262, 62), (286, 52.5), (325, 44.5), (356, 54.5), (384, 70), (426, 83), (900, 83)], float)
HIS = np.array([(168, 60), (190, 70), (206, 92), (235, 88), (262, 81), (286, 77), (325, 64), (356, 70), (384, 74), (426, 83), (900, 83)], float)

#        row   front edge (off, z), outermost (off, z), back edge (off, z): split skirts, from the waist to the floor
TAILS = [[352, 5, 563, 60, 610, 0.8, 654], [366, 8, 562, 68, 611, 0.8, 658], [384, 13, 562, 78, 614, 0.8, 667], [404, 18, 562, 87, 617, 0.8, 677], [430, 24, 562.5, 95.5, 621, 0.8, 692], [456, 30, 563, 101.5, 624, 0.8, 700], [490, 37, 563.5, 108.5, 627, 1.0, 704], [540, 46, 565, 116, 630, 3, 708], [620, 57, 567, 125, 635, 5, 712], [720, 66, 569, 134, 640, 7, 719], [880, 80, 573, 148, 647, 10, 731]]
#        row   middle, half width, front, back: a boot, to its sole
BOOTS = [[738, 45.2, 30.6, 604.5, 675], [750, 45.2, 30.2, 605, 675.5], [772, 44.8, 28.6, 607, 674.5], [796, 44.2, 25.8, 609.5, 670.5], [820, 43.6, 22.8, 611, 666.5], [844, 43, 20.4, 612, 662.8], [868, 42.4, 18.8, 612.6, 660.6], [890, 42, 18.2, 612, 659.8], [904, 42, 18.2, 609, 660.6], [916, 42.2, 18.6, 602.5, 662], [928, 42.6, 19.4, 591.5, 663.6], [939, 43, 20.4, 577, 664.6], [948, 43.2, 21.4, 562.5, 665], [956, 43.4, 22.2, 548.5, 665], [962, 43.4, 22.6, 540, 664.8], [968, 43.4, 22.8, 536.6, 664.4]]
BOOTS_HIS = [[744, 57.0, 34.6, 586.5, 664.5], [765, 57.6, 34, 590, 665], [800, 59.4, 30.2, 596.5, 659.5], [835, 60.8, 24.6, 600, 653], [865, 61.8, 21.2, 602.5, 649], [895, 62.5, 19.8, 603, 647.4], [912, 62.8, 19.8, 600, 648.6], [926, 63, 20.6, 590, 651], [938, 63.4, 22, 575, 653.5], [950, 64, 24, 556, 656], [960, 64.6, 26, 538, 658.5], [970, 65.2, 27.4, 524, 660.5], [979, 65.6, 28, 516, 661.5], [987, 65.6, 28.2, 513, 661]]


class Cutter(Tailor):
    """The body as cloth lies on it: it spans from breast to breast and from thigh to thigh."""

    def __init__(self, h, bv, bw, arm, b, own=None):
        super().__init__(h, bv, bw, arm, b)
        self.him, self.own = own is not None, own
        r, a, z, f = self.r, np.abs(self.o), self.z, b["f"]
        t = curve(h.TRUNK, r)
        self.back = back = smooth(z - (t[:, 1] + t[:, 2]) / 2, -6, 6)
        self.a = a
        v, trunk = bv.copy(), (arm < 0.1) & (back < 0.5)
        n = b["n"].copy()
        self.y, self.x = self.canon(bv)
        self.gold = "metal" if self.him else "gold"
        self.waist = 404.0 if self.him else 352.0
        self.tails = [[y, a, zf - 1, x + 2.5, zs, b, zb + 6.5 * float(np.interp(y, [404, 431, 480, 560], [0.3, 1, 1, 0.4]))] for y, a, zf, x, zs, b, zb in h.COATS] if self.him else TAILS
        self.boots = BOOTS_HIS if self.him else BOOTS
        if self.him:
            self.bare = (bv, b)
            return
        for lo, hi, ridge, span, soft in ((222, 292, (24, 36), 26, 12), (420, 482, (17, 34), 24, 16)):
            rows = np.arange(lo - 6, hi + 6, 6.0)
            edge = np.array([z[trunk & (np.abs(r - q) < 7) & (a > ridge[0]) & (a < ridge[1])].min() for q in rows])
            on = smooth(r, lo - 4, lo + 10) * (1 - smooth(r, hi - 26, hi)) * (1 - back) * (a < span)
            v[:, 2] -= np.maximum(z - np.interp(r, rows, edge) - 0.4, 0) * on * h.S
            v = ease(v, f, smooth(r, lo - 6, lo + 8) * (1 - smooth(r, hi - 26, hi)) * smooth(a, span + 8, span - soft + 4) * (1 - back), 12)
            k = (on * smooth(a, span, span - soft))[:, None]
            n = unit(n + (unit(np.stack([bv[:, 0] * 3.0, np.full(len(bv), -0.05), np.full(len(bv), -1.0)], 1)) - n) * k * 0.9)
        self.bare = (bv, b)
        self.v, self.b = v, dict(b, n=n)

    def skin(self, which):
        """Her own skin where no cloth hides it. (His builder does it before.)"""
        if not self.him:
            bv, b = self.bare
            self.h.bare_skin(bv, self.w, b, hidden(which, self.r, self.t)[b["f"]].all(1), shod=True)

    def canon(self, p):
        """Where a point lies on the drawing: row, and how far from the middle."""
        r, a = self.h.row(p), np.abs(self.h.off(p))
        if not self.him:
            return r, a
        y = np.interp(r, ROWS[:, 1], ROWS[:, 0])
        return y, a * np.interp(y, HERS[:, 0], HERS[:, 1]) / np.interp(y, HIS[:, 0], HIS[:, 1])

    def down(self, y):
        """The body's own row for one of the drawing."""
        return np.interp(y, ROWS[:, 0], ROWS[:, 1]) if self.him else y

    def piped(self, name, g, lift, size, paint, mat, pipe, thick=1.5, only=None, calm_=10):
        """A close garment with a cord sewn along its cut edges: what is a seam in cloth is a part of its own here, smooth where the cut is not."""
        h = self.h
        self.shell(name, g, lift, size, paint, mat, even=True)
        q = h.model.parts[-1]
        v, (ids, ww), e = q["v"], q["w"], q["extra"]["g"]
        _u, same = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_inverse=True)
        same = same.ravel()
        first = np.zeros(same.max() + 1, int)
        first[same] = np.arange(len(v))
        f = same[q["f"]]
        all_ = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
        key, n = np.unique(np.sort(all_, 1), axis=0, return_counts=True)
        rim = [k for k in key[n == 1] if (np.abs(e[first[k]]) < 0.02).all()]
        to = {}
        for a, b in rim:
            to.setdefault(a, []).append(b); to.setdefault(b, []).append(a)
        left, i = set(to), 0
        while left:
            ends = [k for k in left if len(to[k]) == 1]
            at_ = ends[0] if ends else next(iter(left))
            way = [at_]
            left.discard(at_)
            while True:
                more = [k for k in to[way[-1]] if k in left]
                if not more:
                    break
                way.append(more[0]); left.discard(more[0])
            ring = len(way) > 5 and way[0] in to[way[-1]]
            idx = first[np.array(way)]
            if len(way) < 12 or (only and not only(v[idx])):
                continue
            c = v[idx]
            if ring:
                c = np.concatenate([c, c[:1]])
            # Even steps, then smoothed: the saw of the triangles goes, the line stays.
            run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
            m = max(int(run[-1] / (4.5 * h.S)), 8)
            c = np.stack([np.interp(np.linspace(0, run[-1], m + 1), run, c[:, k]) for k in range(3)], 1)
            for _ in range(calm_):
                if ring:
                    b = c[:-1]
                    b = b + 0.5 * ((np.roll(b, 1, 0) + np.roll(b, -1, 0)) / 2 - b)
                    c = np.concatenate([b, b[:1]])
                else:
                    c[1:-1] += 0.5 * ((c[:-2] + c[2:]) / 2 - c[1:-1])
            d = np.gradient(c, axis=0) if not ring else np.concatenate([(np.roll(c[:-1], -1, 0) - np.roll(c[:-1], 1, 0)), (c[1:2] - c[-2:-1])])
            d = unit(d)
            near_ = np.argmin(((c[:, None] - v[idx][None]) ** 2).sum(-1), 1)
            out = q["n"][idx][near_]
            out = unit(out - d * (out * d).sum(1)[:, None])
            for _ in range(6):
                out[1:-1] = unit(out[:-2] + out[1:-1] * 2 + out[2:])
            s2 = np.cross(d, out)
            a = np.linspace(0, math.tau, 8)
            c = c - out * 0.7 * h.S
            p = (c[:, None] + h.S * thick * (np.cos(a)[None, :, None] * out[:, None] * 0.9 + np.sin(a)[None, :, None] * s2[:, None] * 1.25)).reshape(-1, 3)
            f_ = quads(8, len(c))
            w = Weights(self.rig, len(p))
            for k in range(ids.shape[1]):
                w.w[np.arange(len(p)), np.repeat(ids[idx][near_][:, k], 8)] += np.repeat(ww[idx][near_][:, k], 8)
            h.put(f"{name}pipe{i}", p, outward(p, f_, np.repeat(c, 8, 0)[f_].mean(1)), grid_uv(8, len(c)), pipe, w.done(), mat)
            i += 1

    def sweep(self, name, mid, across, up, nu, chart, w, mat, closed=True):
        """A roll of cloth along `mid` (n, 3), its section given by `across` and `up` (n, nu, 3 already in metres)."""
        h = self.h
        v = mid[:, None] + across + up
        p, f = v.reshape(-1, 3), quads(nu, len(mid))
        f = outward(p, f, np.repeat(mid, nu, 0)[f].mean(1))
        h.put(name, p, f, grid_uv(nu, len(mid)), chart, w(p), mat, n=normals(p, f))


def hidden(which, r, t):
    """Which points of the skin cloth covers, by row and place on the arm."""
    if which in ("heroine", "own"):
        return np.where(t < -0.5, r > 160, t < 1.84)
    if which == "his own":
        return np.where(t < -0.5, r > 196, t < 1.66)
    return np.where(t < -0.5, r > (196 if which.startswith("his") else 178), t < (1.10 if which == "his traveller" else 1.82))


def wear(which, h, bv, bw, arm, b, own=None):
    dict(heroine=heroine, own=his_own if own else heroine, traveller=his_traveller if own else traveller, mage=his_mage if own else mage, fighter=his_fighter if own else fighter)[which](Cutter(h, bv, bw, arm, b, own))


def heroine(w):
    """Seraphine's own clothes, each over the base body (#262): the suit a close garment instead of paint on the skin, belt, coat and boots as they are."""
    h = w.h
    # Trousers are cloth: the light runs over them in broad planes, not over every muscle beneath.
    v, f, n = w.v, w.b["f"], w.b["n"]
    k = smooth(w.r, 372, 396)[:, None] * (w.t < -0.5)[:, None]
    w.b = dict(w.b, n=unit(n + (calm(v, f, 90) - n) * k))
    end = np.minimum(np.where(w.t < -0.5, w.r - 157, (1.89 - w.t) * 109), 890 - w.r)
    w.shell("suit", np.where((w.t > -0.5) & (w.t < 0.3), 12, end), 0.6, (1800, 1800), h.suit, "cloth")
    h.girdle(w.v, w.w, w.arm)
    if "COAT" in os.environ:  # her standard look goes without (owner, 2026-12-30), as her sheet 02 has it; COAT=1: with the long coat
        h.coat(w.v, w.w, w.arm)
    h.boots()
    w.skin("heroine")


def his_own(w):
    """Elian's own clothes over the base body (#262): jacket and trousers a close garment in the shape his clothes have, the rest as it is."""
    h, b, v = w.h, w.b, w.v
    r, o, z, t, f, n = w.r, w.o, w.z, w.t, b["f"], b["n"]
    c, a = t[f].mean(1), np.abs(o)
    mid = np.abs(o)[f].mean(1)
    flesh = (c > 1.72) | (r[f].mean(1) < 184) & (c < 0) & (mid < np.where(r[f].mean(1) < 171, 60, 27)) | (r[f].min(1) >= 877)
    ahead, sleeve = n[f][..., 2].mean(1) < 0, c > 0.12
    soft = lambda x: 6 * np.log1p(np.exp(np.clip(x / 6, -30, 30)))
    lean = a - np.interp(r, [217, 350, 476], [90, 125, 159.5])
    ww = Weights(w.rig, len(v))
    ww.w[:, : w.w.shape[1]] = w.w
    ww = ww.done()
    for name in ("before", "behind"):  # plain views, so that a straight trim stays straight
        h.chart(name, 1210, 1930, h.suit)
    for part, on, side, drop, z0, z1 in (("", ~sleeve, 1.0, 0, 585, 628), ("arms", sleeve, np.tanh(lean / 4), 340, 634, 646)):
        for name, on2, deep in (("before", ahead, soft(z - z0)), ("behind", ~ahead, soft(z1 - z))):
            u = o + (np.sign(o) if drop else np.tanh(o / 14)) * (0.55 * side * deep + (66 if drop else 0))
            plain = np.stack([np.clip((u + 240) / 480, 0, 1), np.clip((r + drop - 140) / 765, 0, 1)], 1)
            h.put(name + part, v, f[~flesh & on & on2], plain, name, ww, "cloth", n=n, extra=dict(arm=t))
    h.belt(v, w.w, w.arm)
    h.shoulders()
    h.cuffs()
    h.skirts()
    h.cape(v, w.w, w.arm)
    h.shoes()


def shaded(q, col, low, side=0.72):
    """Two clean tones: the sides turn away."""
    return mixed(np.repeat(col[None], len(q.p), 0), low, 0.55 * smooth(np.abs(q.n[:, 0]), side, side + 0.07))


# ---------------------------------------------------------------- her traveller

CREAM, CREAM_LOW, TEAL, TEAL_LOW, TEAL_LIT, SAND, SAND_LOW = RGB(0xF6EEE0, 0xDCC6B6, 0x3F6F68, 0x2A4C4F, 0x548A7E, 0xEBD9AE, 0xC4A574)
GOLD, GOLD_LIT, GOLD_LOW = RGB(0xE8C27C, 0xF8E3AC, 0xC0904A)
RUST, RUST_LOW, RUST_LIT, HIDE, HIDE_LOW, HIDE_LIT, UMBER, UMBER_LOW = RGB(0xCF6A42, 0x9C4233, 0xE88F60, 0x7C5038, 0x573428, 0xA06D4A, 0x4C4148, 0x362D36)

#        row   front edge (off, z), outermost (off, z), back edge (off, z): the vest's two skirts
TAILS = [[352, 5, 563, 60, 610, 0.8, 654], [366, 8, 562, 68, 611, 0.8, 658], [384, 13, 562, 78, 614, 0.8, 667], [404, 18, 562, 87, 617, 0.8, 677], [430, 24, 562.5, 95.5, 621, 0.8, 692], [456, 30, 563, 101.5, 624, 0.8, 700], [490, 37, 563.5, 108.5, 627, 1.0, 704], [540, 46, 565, 116, 630, 3, 708], [620, 61, 568, 125, 635, 7, 712]]
#        row   middle, half width, front, back: a boot, to its sole
BOOTS = [[738, 45.2, 30.6, 604.5, 675], [750, 45.2, 30.2, 605, 675.5], [772, 44.8, 28.6, 607, 674.5], [796, 44.2, 25.8, 609.5, 670.5], [820, 43.6, 22.8, 611, 666.5], [844, 43, 20.4, 612, 662.8], [868, 42.4, 18.8, 612.6, 660.6], [890, 42, 18.2, 612, 659.8], [904, 42, 18.2, 609, 660.6], [916, 42.2, 18.6, 602.5, 662], [928, 42.6, 19.4, 591.5, 663.6], [939, 43, 20.4, 577, 664.6], [948, 43.2, 21.4, 562.5, 665], [956, 43.4, 22.2, 548.5, 665], [962, 43.4, 22.6, 540, 664.8], [968, 43.4, 22.8, 536.6, 664.4]]


def trousers(w, col, low_col, top=356, low=752):
    h = w.h

    def paint(q):
        y, x = w.canon(q.p)
        fr = 1 - smooth(q.n[:, 2], -0.05, 0.2)
        c = shaded(q, col, low_col)
        c = cut_folds(c, x, y, [[(6, 446), (20, 450), (44, 440), (62, 424), (46, 446), (22, 457)], [(8, 462), (24, 462), (40, 470), (22, 469)], [(28, 640), (44, 650), (60, 642), (46, 657), (32, 652)], [(26, 668), (42, 674), (56, 668), (42, 681)]], low_col, 0.55 * fr)
        c = cut_folds(c, x, y, [[(4, 486), (24, 494), (52, 482), (70, 462), (54, 490), (26, 503)], [(24, 664), (42, 672), (60, 662), (44, 680)]], low_col, 0.8 * (1 - fr))
        return mixed(c, h.INK, 0.6 * line(np.abs(q.n[:, 2]), 0.03, 0.03) * (x > 50) * (y > 380))

    g = np.where(w.arm < 0.2, np.minimum(w.y - top, low - w.y), -12)
    w.shell("trousers", g, 2.0, (900, 900), paint, "warm")


def boots(w, cuff, col, low, lit, top=None, fold=True, point=0.0):
    """Boots of soft hide on a flat sole, turned down at the top (`cuff`: its rows). `top`: a lower shaft. `point`: how far the toe runs out to a point."""
    h, him, table = w.h, w.him, w.boots
    ankle, heel = (912.0, 987.0) if him else (900.0, 968.0)
    top = table[0][0] if top is None else top
    ro = np.concatenate([np.linspace(top, ankle - 10, 14), np.linspace(ankle, heel, 15)])
    # On him the foot is turned out, about the ankle; everything on the drawing is hers.
    to_y = (lambda y: np.interp(y, [744, 895, 912, 938, 960, 987], [738, 884, 902, 928, 950, 968])) if him else (lambda y: y)
    place = {}

    def flat(q):
        s = np.where(h.off(q.p) > 0, 1.0, -1.0)
        return to_y(q.fr), 635 + (q.fz - 629) / 1.15 if him else q.fz, np.abs(q.fx) / (1.24 if him else 1), s

    def upper(q):
        y, z, x, _s = flat(q)
        fr = 1 - smooth(q.n[:, 2], -0.1, 0.15)
        c = mixed(np.repeat(col[None], len(y), 0), low, 0.6 * smooth(np.abs(q.n[:, 0]), 0.74, 0.8) * (y < 935))
        c = mixed(c, lit, 0.55 * fr * smooth(np.abs(q.fx + 4), 6.5, 5.5) * smooth(y, 780, 800) * (1 - smooth(y, 870, 880)))
        side = smooth(np.abs(q.n[:, 0]), 0.3, 0.5)
        c = cut_folds(c, z, y, [[(612, 896), (628, 903), (648, 900), (630, 909)], [(604, 912), (622, 916), (640, 912), (622, 922)], [(612, 878), (626, 884), (644, 880), (628, 889)]], low, 0.8 * side)
        c = cut_folds(c, q.fx, y, [[(-14, 890), (0, 899), (14, 891), (0, 905)], [(-15, 908), (0, 915), (15, 908), (0, 921)]], low, 0.8 * fr * (y < 925))
        # The seam round the toe, the strap over the instep.
        toe = 571 + 0.02 * x * x
        c = mixed(c, h.INK, 0.7 * line(z - toe, 0.5) * (y > 925))
        c = mixed(c, low, 0.5 * smooth(z, toe - 1, toe) * smooth(z, toe + 9, toe + 7) * (y > 925))
        s = (y - 926) + (z - 600) * 0.32
        c = mixed(c, h.INK, line(s, 5.2, 0.4) * 0.8)
        c = mixed(c, low * 0.9, line(s, 4.4, 0.3))
        return mixed(c, low * 0.8, smooth(y, 962, 963))

    h.chart("boot", 900, 620, upper)
    h.chart("sole", 160, 64, lambda q: mixed(low * 0.55, low * 0.8, line(to_y(q.fr) - 971, 0.8)))
    h.chart("cuff", 520, 110, lambda q: mixed(mixed(mixed(lit, col, 0.7 * smooth(np.abs(q.n[:, 0]), 0.7, 0.76)), low, line(q.uv[:, 1] - 0.74, 0.03, 0.02) * 0.8), h.INK, 0.5 * line(q.fx, 0.4) * (q.n[:, 2] > 0)))

    def shape(rows, out, s, sg):
        """The boot's rounds; toward the heel the foot is narrow. Its points, and where each lies on the straight foot."""
        rows = np.asarray(rows, float)
        rr = np.clip(rows, table[0][0], table[-1][0])
        v = h.rings(table, rr, 40, sg, np.interp(rows, [ankle, ankle + 60], [1, 1.12]))
        m = h.X(sg * curve(table, rr)[:, 0])[:, None]
        v[..., 0] = m + (v[..., 0] - m) * (1 - 0.24 * smooth(h.zed(v), 600, 655) * smooth(rows, ankle + 25, ankle + 58)[:, None])
        if point:
            on = point * smooth(rows, ankle + 6, ankle + 44)[:, None]
            tip = smooth(-h.zed(v), -606, -552) * on
            v[..., 0] = m + (v[..., 0] - m) * (1 - 0.62 * tip)
            v[..., 2] -= 9 * h.S * tip**2 * np.exp(-(((v[..., 0] - m) / (9 * h.S)) ** 2))
        mid = v[:, :-1].mean(1)[:, None]
        v = v + unit((v - mid) * P(1, 0, 1)) * np.asarray(out, float)[:, None, None] * h.S
        v[..., 1] = h.Y(rows)[:, None]
        more = dict(fr=np.repeat(rows, 41), fz=h.zed(v).ravel(), fx=((h.off(v) - sg * curve(table, rr)[:, 0][:, None]) * sg).ravel())
        if him:
            joint, bend = h.rig.POSED[f"Bip_{s}_Foot"], h.rig.BEND[f"Bip_{s}_Foot"]
            way = math.atan2(*(P(0, 0, -1) @ bend.T)[[0, 2]] * P(-1, -1))
            k = way * smooth(rows, 896, 934)
            x, z = v[..., 0] - joint[0], v[..., 2] - joint[2]
            c_, s_ = np.cos(k)[:, None], np.sin(k)[:, None]
            v[..., 0], v[..., 2] = joint[0] + x * c_ + z * s_, joint[2] - x * s_ + z * c_
        return v, more

    def sew(name, rows, out, s, sg, chart, wave=0.0):
        v, more = shape(rows, out, s, sg)
        y, z = more["fr"], more["fz"]
        foot = smooth(y, ankle - 2, ankle + 32)
        toe = smooth(-z, -590, -574) * foot * smooth(y, ankle + 38, ankle + 62)
        ww = Weights(h.rig, len(y)).add(f"Bip_{s}_LowerLeg", 1 - foot).add(f"Bip_{s}_Foot", foot - toe).add(f"Bip_{s}_ToeBase", toe).done()
        cen = np.repeat(v[:, :-1].mean(1), 41, 0)
        if wave:
            v[..., 1] += h.S * wave * (np.cos(np.linspace(0, math.tau, 41)) * np.linspace(1, 0.6, len(rows))[:, None])
        p, f = v.reshape(-1, 3), quads(41, len(rows))
        h.put(name + s, p, outward(p, f, cen[f].mean(1)), grid_uv(41, len(rows)), chart, ww, "warm", extra=more)

    end = h.SOLE if him else h.GROUND
    for s, sg in (("L", 1), ("R", -1)):
        sew("boot", ro, np.zeros(len(ro)), s, sg, "boot")
        sew("sole", np.array([heel - 1.6, heel - 1.4, heel + 0.4, end - 1, end - 0.05, end]), [-2, 1.4, 1.9, 1.9, 1.0, -8], s, sg, "sole")
        if cuff:
            lo, hi = cuff
            sew("cuff", np.array([hi, hi - 0.4, (lo + hi) / 2, lo + 2.5, lo, lo + 0.5, lo + 8]), [0.4, 3.4, 3.9, 3.6, 2.2, 0.4, -1.2] if fold else [0.2, 1.6, 2.0, 1.6, 0.8, 0.2, -1.2], s, sg, "cuff", 3.5)
    return shape


def sleeves(w, col, low, cuff, cuff_low, table, close=1.80, full=1.0, mat="pale", bands=(), seam=True):
    """Full sleeves, gathered into a cuff."""
    h = w.h
    pleat = lambda a, t: full * (1.4 * np.sin(a * 9 + 1.2 * np.sin(a * 3))) * smooth(t, 1.1, 1.6) * (1 - smooth(t, 1.76, 1.8)) + 0.6 * np.sin(a * 7) * smooth(t, 0.25, 0.4) * (1 - smooth(t, 0.5, 0.8))

    def paint(q):
        a, t = q.uv[:, 0] * math.tau, q.t
        c = np.repeat(col[None], len(a), 0)
        c = mixed(c, low, 0.75 * min(full, 1) * smooth(np.sin(a * 9 + 1.2 * np.sin(a * 3) - 1.0) - 1.5 * (1 - smooth(t, 1.2, 1.7)), 0.42, 0.5) * (t < close))
        c = mixed(c, low, 0.7 * smooth(np.sin(a * 2 + t * 8), 0.8, 0.86) * smooth(t, 0.75, 0.85) * smooth(t, 1.2, 1.1))  # at the bend
        c = mixed(c, low, 0.75 * smooth(-q.n[:, 1], 0.30, 0.36))
        on = t > close + 0.004
        c = np.where(on[:, None], mixed(np.repeat(cuff[None], len(a), 0), cuff_low, 0.7 * smooth(-q.n[:, 1], 0.0, 0.1)), c)
        for at_, wd, tone in bands:
            c = mixed(mixed(c, h.INK, line(t - at_, wd + 0.004, 0.003) * 0.7), tone, line(t - at_, wd, 0.003))
        return mixed(c, h.INK, 0.6 * line(t - close - 0.004, 0.004, 0.004))

    h.chart("sleeve", 640, 760, paint)
    h.chart("sleevein", 64, 64, lambda q: np.repeat(low[None] * 0.8, len(q.uv), 0))
    for s in "LR":
        w.tube("sleeve" + s, s, table, 40, "sleeve", pleat, mat=mat, back="sleevein")


def traveller(w):
    h, r, o, z, t, a, back = w.h, w.r, w.o, w.z, w.t, w.a, w.back
    trousers(w, UMBER, UMBER_LOW)
    boots(w, (740, 764), HIDE, HIDE_LOW, HIDE_LIT)

    # The blouse: what the vest leaves of it, to the top of the arm.
    def linen(q):
        y, x, fr = h.row(q.p), np.abs(h.off(q.p)), 1 - smooth(q.n[:, 2], 0.0, 0.25)
        c = np.repeat(CREAM[None], len(y), 0)
        c = mixed(c, CREAM_LOW, 0.8 * smooth(y, 186, 180) * (q.arm < 0))  # the scarf's shade
        c = cut_folds(c, x, y, [[(20, 188), (28, 200), (31, 216), (24, 204)], [(6, 186), (12, 204), (12, 226), (8, 208)]], CREAM_LOW, 0.8 * fr * (q.arm < 0))
        c = mixed(c, h.INK, 0.6 * line(h.off(q.p) - 0.6, 0.35) * fr * (q.arm < 0))
        return c

    g = np.minimum(np.minimum(r - 168, 330 - r), (0.36 - t) * 109)
    w.shell("blouse", g, 1.8, (760, 760), linen, "pale")
    sleeves(w, CREAM, CREAM_LOW, HIDE, HIDE_LOW, [(0.22, 1.6), (0.34, 4.0), (0.6, 5.4), (1.0, 6.4), (1.4, 8.6), (1.64, 10.4), (1.755, 6.5), (1.80, 2.2), (1.90, 2.0)])

    # The vest: a deep opening before, close to the waist, its edges bound in sand.
    over = np.interp(a, [0, 5, 11, 18, 26, 34], [266, 250, 228, 204, 184, 168])
    g = np.where(back < 0.5, r - over, r - 171 - 0.06 * a) * 0.72
    hole = np.where(t > -0.5, np.minimum((0.10 - t) * 109, 14), 14)
    g = np.minimum(np.minimum(g, hole), 372 - r)

    def vest(q):
        y, x, fr = h.row(q.p), np.abs(h.off(q.p)), 1 - smooth(q.n[:, 2], 0.0, 0.25)
        c = shaded(q, TEAL, TEAL_LOW, 0.76)
        c = cut_folds(c, x, y, [[(2, 279), (12, 276), (26, 272), (42, 263), (56, 258), (62, 272), (52, 288), (38, 291), (20, 288), (8, 285)]], TEAL_LOW, 0.85 * fr)
        c = cut_folds(c, x, y, [[(10, 352), (18, 330), (22, 306), (25, 332), (20, 352)], [(30, 352), (38, 332), (44, 318), (42, 338), (38, 352)]], TEAL_LOW, 0.85 * fr)
        c = cut_folds(c, x, y, [[(8, 352), (12, 320), (16, 280), (20, 320), (16, 352)], [(26, 206), (38, 226), (42, 252), (32, 230)]], TEAL_LOW, 0.8 * (1 - fr))
        seam = x - curve([[172, 34], [230, 36], [262, 34], [290, 27], [325, 22], [372, 28]], np.clip(y, 172, 372))[:, 0]
        c = mixed(c, h.INK, 0.55 * line(seam, 0.35) * (y > 240))
        # Laced before: a dark gap, crossed by a cord of sand.
        gap = (y > 262) & (fr > 0.5)
        lace = np.minimum(np.abs((y - 268 + x * 1.5) % 13 - 6.5), np.abs((y - 268 - x * 1.5) % 13 - 6.5))
        c = np.where(gap[:, None], mixed(c, CREAM_LOW * 0.92, 1 - smooth(x, 4.0, 4.4)), c)
        c = np.where(gap[:, None], mixed(c, h.INK, line(x - 4.4, 0.45) * 0.9), c)
        c = np.where((gap & (x < 7.4))[:, None], mixed(mixed(c, h.INK, (1 - smooth(lace, 1.2, 1.7)) * 0.8), SAND, 1 - smooth(lace, 0.7, 1.0)), c)
        return mixed(c, TEAL_LOW, 0.8 * line(q.g - 3.4, 0.5) * (y < 262))

    h.chart("cord", 32, 64, lambda q: mixed(np.repeat(SAND[None], len(q.p), 0), SAND_LOW, 0.7 * smooth(-q.n[:, 1], 0.1, 0.2)))
    w.piped("vest", g, 4.4, (1000, 1000), vest, "cool", "cord", only=lambda c: h.row(c).min() < 300)

    hold = w.hold(k=10)
    tails(w, TEAL, TEAL_LOW, TEAL_LIT, SAND, SAND_LOW)
    belt(w, hold)
    hung(w)
    scarf(w, hold, RUST, RUST_LOW, RUST_LIT, SAND)
    w.skin("traveller")


def tails(w, col, low, lit, trim, trim_low, hem=582.0, longer=None, inside=None, amp=4.2, mat="cool", border=8.5, paint_more=None):
    """Split skirts, open before: two halves on the bones OpenCoat.ts slides aside for a raised thigh."""
    h, TOP, HEM = w.h, w.waist, float(hem)
    NU, NV, table, q0 = 25, 15 if HEM - TOP < 330 else 21, w.tails, TOP - 352.0
    k_, r_ = np.meshgrid(np.linspace(0, 1, NU), np.concatenate([np.linspace(TOP, TOP + 78, 6), np.linspace(TOP + 98, HEM, NV - 6)]))
    longer = longer or (lambda k: 118 * smooth(k, -0.10, 0.95) - 84 - 10 * np.exp(-k / 0.06))  # short before, falling away to the back

    side = 0

    def surface(k, r):
        r = np.asarray(r, float) + longer(k) * smooth(r, TOP + 78, HEM)
        xf, zf, xs, zs, xb, zb = np.moveaxis(curve(table, np.clip(r, TOP, table[-1][0])), -1, 0)
        m, e = 0.46, 0.80
        a, b = np.clip(k / m, 0, 1) * math.pi / 2, np.clip((k - m) / (1 - m), 0, 1) * math.pi / 2
        x = np.where(k < m, xf + (xs - xf) * np.sin(a) ** e, xb + (xs - xb) * np.cos(b) ** e)
        z = np.where(k < m, zs - (zs - zf) * np.cos(a) ** e, zs + (zb - zs) * np.sin(b) ** e)
        d = amp * smooth(r, TOP + 28, TOP + 208) * np.sin(k * math.tau * 4 + 0.6)
        # Behind, the halves lie one over the other down to the seat, then part.
        lap = smooth(k, 0.86, 1.0) * (1 - smooth(r, TOP + 118, max(TOP + 208, HEM)))
        return x + d * np.sin(np.pi * k) - (3.7 + xb) * lap, z - d * np.cos(np.pi * k) + side * 1.1 * lap, r

    cols, down = np.linspace(0.03, 0.97, 5), tuple(TOP + 88 + (HEM - TOP - 92) * k for k in ((0, 0.36, 0.72, 1) if HEM - TOP < 330 else (0, 0.25, 0.5, 0.75, 1)))
    KNOTS = [TOP + 52, TOP + 73] + [(a + b) / 2 for a, b in zip(down, down[1:])]

    def paint(q):
        k, y = q.uv[:, 0] * 200, 352 + (q.r - TOP) * np.interp(q.r - TOP, [0, 80, HEM - TOP], [1, 1, 230 / (HEM - TOP)])  # as the short one is drawn
        c = np.repeat(col[None], len(k), 0)
        fold = np.sin(q.uv[:, 0] * math.tau * 4 + 0.6 - 0.9)
        c = cut_folds(c, k, y, [[(x - wd, 600), (x + wd, 600), (x + wd * 0.6, 500), (x + sl, top), (x - wd * 0.5, 510)] for x, wd, sl, top in ((36, 9, -3, 392), (84, 11, -4, 380), (134, 10, -4, 400), (180, 9, -2, 385))], low, 0.9)
        c = cut_folds(c, k, y, [[(x - 4, 350), (x + 5, 350), (x + 1, 440)] for x in (18, 60, 108, 158)], low, 0.8)
        c = cut_folds(c, k, y, [[(x - wd, 600), (x + wd, 600), (x + wd * 0.5, 510), (x, 430), (x - wd * 0.6, 520)] for x, wd in ((14, 5), (60, 6), (110, 6), (160, 5))], lit, 0.65)
        c = mixed(c, low * 0.72, 1 - smooth(y, 371, 374))  # the belt's shade
        e = np.minimum(HEM - q.r, np.where(k < 100, q.front, 1e3))
        c = mixed(c, h.INK, line(e - border - 0.1, 0.45) * 0.8)
        c = mixed(c, mixed(trim, trim_low, 0.7 * smooth(fold, 0.2, 0.35)), 1 - smooth(e, border - 0.4, border))
        c = mixed(c, trim_low, line(e - border - 3.9, 0.7, 0.3))
        if paint_more:
            c = paint_more(c, q, k, y, e)
        return mixed(c, h.INK, line(q.back, 0.5) * (y < 500) * 0.8)

    h.chart("tails", 1000, 620 if HEM - TOP < 330 else 1000, paint)
    h.chart("tailsin", 220, 220, lambda q: mixed(inside if inside is not None else trim_low, (inside if inside is not None else trim_low) * 0.72, np.maximum(smooth(np.sin(q.uv[:, 0] * 25), 0.2, 0.4) * 0.8, smooth(q.r, TOP + 148, TOP + 48))))
    for s, sg in (("L", 1), ("R", -1)):
        side = sg
        x, z, y = surface(k_.ravel(), r_.ravel())
        v = h.XYZ(sg * x, y, z)
        f = quads(NU, NV)
        f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1), np.full(len(f), h.Z(618))], 1))
        n = normals(v, f)
        run = np.concatenate([np.zeros((NV, 1)), np.cumsum(np.linalg.norm(np.diff(v.reshape(NV, NU, 3), axis=1), axis=-1), 1)], 1) / h.S
        more = dict(r=r_.ravel(), front=run.ravel(), back=(run[:, -1:] - run).ravel())
        names = []
        for i, q in enumerate(cols):
            at_ = lambda y: (lambda a: h.XYZ(sg * float(a[0]), float(a[2]), float(a[1])))(surface(np.array(q), np.array(float(y))))
            flap = h.rig.chain(f"Flap_{s}s{i}_", [at_(TOP + 48)], "Bip_C_Hips")
            names.append(flap + h.rig.chain(f"Coat_{s}{i}_", [at_(y) for y in down], flap[0]))
        ww = Weights(h.rig, len(v))
        d, g = np.interp(r_.ravel(), KNOTS, np.arange(len(KNOTS))), np.interp(k_.ravel(), cols, np.arange(5))
        for i in range(5):
            h.rig.column(names[i], "Bip_C_Hips", d, ww, np.clip(1 - np.abs(g - i), 0, 1))
        # At the waist it goes with the body; behind down to the seat, or a leg that swings back comes through.
        seat = smooth(k_.ravel(), 0.42, 0.72)
        top = smooth(r_.ravel(), TOP + 10 + 36 * seat, TOP + 40 + 108 * seat)[:, None]
        ww.w = near(h.rig, v, w.v, w.w, 16, w.arm < 0.05).w * (1 - top) + top * ww.w
        ww = ww.done()
        uv = np.stack([k_.ravel(), (r_.ravel() - TOP) / (HEM - TOP)], 1)
        h.put("tails" + s, v, f, uv, "tails", ww, mat, n=n, extra=more, keep=True)
        deep = 0.0004 + 0.0024 * smooth(np.minimum(np.minimum(more["front"], more["back"]), HEM - more["r"]), 0, 4)
        h.put("tailsin" + s, v - n * deep[:, None], f[:, ::-1], uv, "tailsin", ww, "liner", n=-n, extra=more, keep=True)


def belt(w, hold, col=HIDE, low=HIDE_LOW, lit=HIDE_LIT, stitch=SAND_LOW, buckle=True, wide=1.0):
    h, d0 = w.h, w.waist - 352.0
    table = h.GIRDLE if not w.him else [[390, 70, 545.5, 651.5], [402, 73.5, 543.5, 655], [411, 76.5, 541.4, 658], [418, 80, 540, 661], [430, 86, 538.4, 665]]
    prof = [(345, -3), (345.4, 3.4), (347, 5.0), (357, 5.6), (367, 5.4), (369, 4.0), (369.6, -2)]
    v = h.rings(table, np.clip([y + d0 for y, _ in prof], table[0][0], table[-1][0]), 56, square=1.24 if w.him else 1.12)
    out = unit((v - P(0, 0, h.Z(609))) * P(1, 0, 1))
    v = v + out * np.array([k for _, k in prof])[:, None, None] * h.S
    v[..., 1] = h.Y(np.array([357 + (y - 357) * wide + d0 for y, _ in prof]))[:, None]

    def hide(q):
        y, x = 357 + (h.row(q.p) - d0 - 357) / wide, h.off(q.p)
        c = mixed(np.repeat(col[None], len(y), 0), low, 0.7 * smooth(np.abs(q.n[:, 0]), 0.75, 0.81))
        c = mixed(c, lit, 0.8 * line(y - 349.4, 0.7))
        c = mixed(c, stitch, 0.9 * np.maximum(line(y - 352, 0.35), line(y - 364, 0.35)) * (np.sin(np.arctan2(x, h.zed(q.p) - 609) * 90) > -0.3))
        return mixed(c, h.INK, 0.7 * line(y - 367.6, 0.4))

    h.chart("belt", 1200, 110, hide)
    h.around("belt", v, "belt", hold, "warm")
    if not buckle:
        return
    # The buckle: a square ring of brass with its tongue.
    zb = float(curve(table, np.array(357.0 + d0))[1]) - 6.8
    c, n = h.XYZ(0, 357.2 + d0, zb), P(0, 0.02, -1)
    a = np.linspace(0, math.tau, 33)
    sq = lambda e: np.sign(e) * np.abs(e) ** 0.45
    prof2 = [(0.60, -1.5), (0.62, 1.4), (0.80, 2.4), (0.98, 1.4), (1.0, -1.5)]
    v = np.stack([c + h.S * (sq(np.sin(a))[:, None] * P(-13.5, 0, 0) * k + sq(np.cos(a))[:, None] * P(0, 12.5, 0) * k + n * q) for k, q in prof2])
    brass = lambda q: mixed(mixed(GOLD, GOLD_LIT, smooth(q.n[:, 1] - 0.4 * q.n[:, 2], 0.5, 0.6)), GOLD_LOW, smooth(-q.n[:, 1], 0.2, 0.3))
    h.chart("brass", 128, 64, brass)
    p, f = v.reshape(-1, 3), quads(33, 5)
    ring = np.repeat((c + h.S * (sq(np.sin(a))[:, None] * P(-10.8, 0, 0) + sq(np.cos(a))[:, None] * P(0, 10, 0)))[None], 5, 0).reshape(-1, 3)
    one = lambda p: hold(np.repeat(c[None], len(p), 0))
    h.put("buckle", p, outward(p, f, ring[f].mean(1)), grid_uv(33, 5), "brass", one(p), w.gold)
    tongue(h, "tongue", [(-9.5, 357.2 + d0, zb - 3.4), (10.5, 357.2 + d0, zb - 3.6)], 1.3, 1.0, "brass", one, w.gold)


def hung(w):
    """A second strap, aslant over the right hip, and the pouch that hangs from it."""
    h, d0 = w.h, w.waist - 352.0
    ang = np.linspace(0, math.tau, 57)
    slope = 377 + d0 + (5 if w.him else 0) - 11 * np.sin(ang - 0.35)  # lower on her right
    tab = np.array([curve(w.tails, np.array(float(y))) for y in slope])
    x = tab[:, 2] * np.sign(np.sin(ang)) * np.abs(np.sin(ang)) ** 0.84
    zf, zb = tab[:, 1], tab[:, 5]
    zz = (zf + zb) / 2 - (zb - zf) / 2 * np.sign(np.cos(ang)) * np.abs(np.cos(ang)) ** 0.84
    mid = h.XYZ(x, slope, zz)
    away = unit((mid - P(0, 0, h.Z(612)) - mid * P(0, 1, 0)) * P(1, 0, 1))
    sec = [(-4.6, 0.6), (-4.2, 5.0), (0, 5.8), (4.2, 5.0), (4.6, 0.6)]
    v = np.stack([mid + away * k * h.S + P(0, -y * h.S, 0) for y, k in sec])
    h.chart("strap", 1100, 60, lambda q: mixed(mixed(np.repeat(HIDE_LOW[None], len(q.uv), 0), HIDE, line(q.uv[:, 1] - 0.5, 0.26, 0.04)), GOLD, (np.abs((q.uv[:, 0] * 60) % 1 - 0.5) < 0.12) * line(q.uv[:, 1] - 0.5, 0.09, 0.03) * (np.abs(q.uv[:, 0] - 0.85) < 0.1)))
    hips = w.on("Bip_C_Hips")
    h.around("strap", v, "strap", hips, "warm")
    pouch(w, "pouch", 0.80, (30, 33, 13), hips, mid, away, ang)


def tongue(h, name, ends, wide, thick, chart, w, mat):
    a, b = h.XYZ(*ends[0]), h.XYZ(*ends[1])
    d = unit(b - a)
    s1, s2 = P(0, 1, 0), P(0, 0, -1)
    u = np.linspace(0, math.tau, 9)
    v = np.stack([a + (b - a) * k + h.S * m * (np.cos(u)[:, None] * s1 * wide + np.sin(u)[:, None] * s2 * thick) for k, m in ((0, 0.01), (0, 1), (1, 0.8), (1, 0.01))])
    p, f = v.reshape(-1, 3), quads(9, 4)
    h.put(name, p, outward(p, f, (a + b) / 2), grid_uv(9, 4), chart, w(p), mat)


def pouch(w, name, turn, size, weight, mid, away, ang):
    """A soft bag with a flap, hung on the strap at a turn round her (0.75: her right side)."""
    h = w.h
    at_ = np.stack([np.interp(turn * math.tau, ang, mid[:, i]) for i in range(3)], 0)
    n = unit(np.stack([np.interp(turn * math.tau, ang, away[:, i]) for i in range(3)], 0))
    s1 = unit(np.cross(P(0, 1, 0), n))
    wd, tall, deep = size
    y, u = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, math.tau, 29), indexing="ij")
    sq = lambda e, k: np.sign(e) * np.abs(e) ** k
    body = np.sin(np.clip(0.02 + y * 0.97, 0, 1) * math.pi) ** 0.34 * (0.9 + 0.12 * y)
    v = at_ + h.S * ((sq(np.sin(u), 0.6) * wd / 2 * body)[..., None] * s1 + ((sq(np.cos(u), 0.6) * deep / 2 * body + deep / 2 + 2.6))[..., None] * n + (6 - y * tall)[..., None] * P(0, 1, 0))
    p, f = v.reshape(-1, 3), quads(29, 9)

    def hide(q):
        k, x = q.uv[:, 1] * tall, (q.uv[:, 0] * 2) % 1
        front = smooth(np.cos(q.uv[:, 0] * math.tau), 0.0, 0.2)
        across = np.sin(q.uv[:, 0] * math.tau)
        flap = 15 - 4.5 * across**2
        c = mixed(np.repeat(HIDE[None], len(k), 0), HIDE_LOW, 0.8 * smooth(k, flap + 4, flap) * smooth(k, flap - 0.5, flap))
        c = mixed(c, HIDE_LOW, 0.7 * (1 - front))
        c = np.where((k < flap)[:, None], mixed(c, HIDE_LIT, 0.75 * front), c)
        c = mixed(c, h.INK, line(k - flap, 0.5) * 0.85 * front)
        c = mixed(c, SAND_LOW, line(k - flap + 2, 0.3) * front * 0.8)
        return mixed(mixed(c, h.INK, (1 - smooth(np.hypot(across * wd / 2, k - 13.2), 2.4, 2.9)) * front), GOLD, (1 - smooth(np.hypot(across * wd / 2, k - 13.2), 1.7, 2.1)) * front)

    h.chart(name, 340, 220, hide)
    c = at_ + n * h.S * (deep / 2 + 2.6)
    h.put(name, p, outward(p, f, np.stack([np.full(len(f), c[0]), p[f][..., 1].mean(1), np.full(len(f), c[2])], 1)), grid_uv(29, 9), name, weight(p), "warm")


# the way a scarf's end hangs down her back, and his
HANGS = {False: np.array([(17, 168, 655), (21, 182, 667), (24, 205, 676), (26, 240, 678), (28, 285, 676), (30, 330, 676), (32, 372, 681)], float),
         True: np.array([(24, 182, 646), (29, 196, 664), (33, 222, 683), (36, 260, 688), (38, 310, 684), (40, 360, 679), (42, 408, 681)], float)}


def scarf(w, hold, col, low, lit, stripe, end=True):
    """Wound twice round the neck, one end down her back."""
    h, S = w.h, w.h.S
    NA, NB = 65, 19
    a = np.linspace(0, math.tau, NA)
    b = np.linspace(0, math.tau, NB)

    def cloth(q):
        u, k = q.uv[:, 1], q.uv[:, 0] * math.tau
        tw = np.sin(k * 3 + u * math.tau * 2 + 0.8 * np.sin(u * math.tau * 3))
        c = mixed(np.repeat(col[None], len(u), 0), low, 0.9 * smooth(tw, 0.52, 0.6))
        c = mixed(c, lit, 0.7 * smooth(-tw, 0.78, 0.85) * smooth(q.n[:, 1], -0.1, 0.1))
        return mixed(c, low, 0.9 * smooth(-q.n[:, 1], 0.45, 0.52))

    h.chart("scarf", 260, 1000, cloth)
    # half width, front, back (px from the neck's middle), row before and behind, thick across and tall
    for name, wd, fr, bk, r0, r1, thick, tall, ph in (("scarf0", 23.5, 26, 27, 169, 163, 7.6, 8.6, 0.0), ("scarf1", 30, 37, 29, 187, 174, 8.6, 10.5, 1.7)) if not w.him else (("scarf0", 32, 31, 32, 184, 173, 8.6, 9.6, 0.0), ("scarf1", 41, 45, 36, 204, 186, 10.5, 12, 1.7)):
        zc = 614 if w.him else 629
        mid = h.XYZ(wd * np.sin(a), r0 + (r1 - r0) * (1 - np.cos(a)) / 2, zc - np.where(np.cos(a) > 0, fr, bk) * np.cos(a))
        out = unit((mid - h.XYZ(0, 0, zc)) * P(1, 0, 1))
        lean = 0.35 * (1 + np.cos(a)) / 2  # before, the roll lies on the chest
        o1 = out * np.cos(lean)[:, None] - P(0, 1, 0) * np.sin(lean)[:, None]
        u1 = out * np.sin(lean)[:, None] + P(0, 1, 0) * np.cos(lean)[:, None]
        fat = 1 + 0.10 * np.sin(b[None] * 3 + a[:, None] * 2 + ph + 0.8 * np.sin(a[:, None] * 3)) + 0.06 * np.sin(a[:, None] * 5 + ph)
        w.sweep(name, mid, (np.cos(b)[None] * thick * fat * S)[..., None] * o1[:, None], (np.sin(b)[None] * tall * fat * S)[..., None] * u1[:, None], NB, "scarf", hold, "warm")
    if not end:
        return
    # The end that hangs: over the left shoulder blade, on a chain of its own.
    line_ = HANGS[w.him]
    s = np.linspace(0, len(line_) - 1, 22)
    c = np.stack([curve(np.c_[np.arange(len(line_)), line_], s)[:, i] for i in range(3)], 1)
    half = np.interp(s / s[-1], [0, 0.12, 0.5, 1], [6, 9.5, 12.5, 15.5])
    e = np.linspace(-1, 1, 9)
    chain = h.rig.chain("Scarf_", [h.XYZ(*c[i]) for i in (3, 8, 13, 18)], "Bip_C_UpperChest")
    ww = lambda p: h.rig.column(chain, "Bip_C_UpperChest", np.interp(h.row(p), np.array([175, 215, 262, 310, 350]) + (24 if w.him else 0), np.arange(5)) * 0.999).done()

    def tail(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = mixed(np.repeat(col[None], len(x), 0), lit, 0.5 * pen([(-0.55, 0.1), (-0.5, 0.5), (-0.62, 0.95)], x, y, 0.12, 0.03))
        c = mixed(c, low, 0.85 * np.maximum(pen([(0.05, 0.0), (0.2, 0.45), (0.12, 0.9)], x, y, 0.16, 0.03), pen([(0.75, 0.05), (0.72, 0.5), (0.8, 1.0)], x, y, 0.12, 0.03)))
        for at_, wd in ((0.86, 0.012), (0.90, 0.006), (0.82, 0.006)):
            c = mixed(c, stripe, line(y - at_, wd, 0.003))
        return mixed(c, h.INK, 0.6 * line(y - 0.955, 0.003, 0.002))

    h.chart("scarfend", 180, 900, tail)
    fold = 1.9 * np.sin(e * 5.2 + 0.4)
    y = c[:, 1, None] + np.where(s[:, None] > s[-2], 5 * np.abs(np.sin(e * 11)), 0)  # its fringe
    v = h.XYZ(c[:, 0, None] + half[:, None] * e, y, c[:, 2, None] + fold * smooth(s, 0.5, 2)[:, None]).reshape(-1, 3)
    f = quads(9, 22)
    nf = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])
    f = f if nf[2] > 0 else f[:, ::-1]
    n = normals(v, f)
    h.put("scarfend", v + n * 0.0006, f, grid_uv(9, 22), "scarfend", ww(v), "warm", n=n, keep=True)
    h.put("scarfendb", v - n * 0.0006, f[:, ::-1], grid_uv(9, 22), "scarfend", ww(v), "warm", n=-n, keep=True)


# ---------------------------------------------------------------- pieces the others share

IRON, IRON_LIT, IRON_LOW, DARK, DARK_LOW, DARK_LIT = RGB(0xB3B6BF, 0xECEEF2, 0x777B8C, 0x4A3A40, 0x33272F, 0x6B535A)


def cord(w, col, low):
    w.h.chart("cord", 32, 64, lambda q: mixed(np.repeat(col[None], len(q.p), 0), low, 0.7 * smooth(-q.n[:, 1], 0.1, 0.2)))


def torso(w, name, over, col, low, lift, mat, more=None, nape=171, hole=0.10, low_=363, pipe=True, folds=True, thick=1.5):
    """What covers the trunk: `over` (across, row), its opening before; `more(c, q, y, x, front)`: what is drawn on it."""
    h = w.h
    y, x, t = w.y, w.x, w.t
    g = np.where(w.back < 0.5, y - np.interp(x, *np.array(over, float).T), y - nape - 0.06 * x) * 0.72
    g = np.minimum(np.minimum(g, np.where(t > -0.5, np.minimum((hole - t) * 109, 14), 14)), low_ - y)

    def paint(q):
        y, x = w.canon(q.p)
        fr = 1 - smooth(q.n[:, 2], 0.0, 0.25)
        c = np.where((q.arm < 0)[:, None], shaded(q, col, low, 0.76), col[None])
        if folds and not w.him:
            c = cut_folds(c, x, y, [[(2, 279), (12, 276), (26, 272), (42, 263), (56, 258), (62, 272), (52, 288), (38, 291), (20, 288), (8, 285)]], low, 0.85 * fr)
        if folds and w.him:  # the chest's lower edge, a pull from the shoulder
            c = cut_folds(c, x, y, [[(8, 270), (24, 273), (44, 266), (58, 250), (56, 266), (42, 279), (22, 281)], [(50, 214), (44, 232), (36, 244), (42, 226)]], low, 0.8 * fr)
        if folds:
            c = cut_folds(c, x, y, [[(10, 352), (18, 330), (22, 306), (25, 332), (20, 352)], [(30, 352), (38, 332), (44, 318), (42, 338), (38, 352)]], low, 0.85 * fr)
            c = cut_folds(c, x, y, [[(8, 352), (12, 320), (16, 280), (20, 320), (16, 352)], [(26, 206), (38, 226), (42, 252), (32, 230)]], low, 0.8 * (1 - fr))
        return more(c, q, y, x, fr) if more else c

    if pipe:
        w.piped(name, g, lift, (1000, 1000), paint, mat, "cord", thick=thick, only=lambda c: w.canon(c)[0].min() < 300 and (hole < 0.2 or w.canon(c)[1].min() < 15))
    else:
        w.shell(name, g, lift, (900, 900), paint, mat)


def shirt(w, col, low, lift=1.8, top=168, arm=0.36, mat="pale", more=None):
    """The layer beneath: from the neck to the waist and the top of the arm."""
    def paint(q):
        y, x = w.canon(q.p)
        fr = 1 - smooth(q.n[:, 2], 0.0, 0.25)
        c = np.repeat(col[None], len(y), 0)
        c = mixed(c, low, 0.8 * smooth(y, 186, 180) * (q.arm < 0))
        c = cut_folds(c, x, y, [[(20, 188), (28, 200), (31, 216), (24, 204)], [(6, 186), (12, 204), (12, 226), (8, 208)]], low, 0.8 * fr * (q.arm < 0))
        return more(c, q, y, x, fr) if more else c

    w.shell("under", np.minimum(np.minimum(w.y - top, 362 - w.y), (arm - w.t) * 109), lift, (760, 760), paint, mat)


def collar(w, name, col, low, trim, rows, out=(2.0, 3.6), gap=0.0, mat="pale"):
    """A collar that stands round the neck: `rows` its lower edge before and behind, then its upper one; `gap`: how far it is open before, radians."""
    h = w.h
    a = np.linspace(gap, math.tau - gap, 49)
    k = (1 - np.cos(a)) / 2
    (l0, l1), (t0, t1) = rows
    neck = (17.4, 609, 650) if not w.him else (26.0, 585.5, 641)
    prof = [(0.0, 0.0), (0.35, 0.3), (0.7, 0.6), (0.97, 1.0), (1.0, 0.7), (0.97, 0.3), (0.5, 0.0)]
    v = []
    for i, (u, _m) in enumerate(prof):
        o = out[0] + (out[1] - out[0]) * u - (1.3 if i > 3 else 0)
        y = (l0 + (l1 - l0) * k) * (1 - u) + (t0 + (t1 - t0) * k) * u
        flare = 5.0 * (1 - u) ** 2
        v.append(h.XYZ((neck[0] + o + flare * 1.6) * np.sin(a), y, (neck[1] + neck[2]) / 2 - ((neck[2] - neck[1]) / 2 + o + flare) * np.cos(a)))
    v = np.stack(v)
    p, f = v.reshape(-1, 3), quads(49, len(prof))
    zc = h.Z((neck[1] + neck[2]) / 2)
    f = outward(p, f, np.stack([np.zeros(len(f)), p[f][..., 1].mean(1), np.full(len(f), zc)], 1))
    inner = f.min(1) >= 49 * 4
    f = np.where(inner[:, None], f[:, ::-1], f)

    def paint(q):
        u = np.interp(q.uv[:, 1] * (len(prof) - 1), np.arange(len(prof)), [u for u, _ in prof])
        c = shaded(q, col, low, 0.7)
        c = mixed(c, low, 0.9 * smooth(q.uv[:, 1], 0.70, 0.75))
        e = np.minimum((1 - u) * 20, np.minimum(q.uv[:, 0], 1 - q.uv[:, 0]) * 130 + (99 if gap == 0 else 0))
        c = mixed(c, h.INK, line(e - 3.4, 0.4) * 0.8)
        return mixed(c, trim, 1 - smooth(e, 2.9, 3.2))

    h.chart(name, 520, 130, paint)
    hold = lambda p: Weights(h.rig, len(p)).add("Bip_C_Neck", 0.45 * smooth(h.row(p), l0, t0) + 1e-6).add("Bip_C_UpperChest", 1 - 0.45 * smooth(h.row(p), l0, t0)).done()
    h.put(name, p, f, grid_uv(49, len(prof)), name, hold(p), mat, keep=True)


def banner(w, name, path, half, marks, parent, chain, paint, mat, size=(180, 900), first=3, off_=0.6):
    """A band of cloth along points (off, row, z), seen from both sides; from its point `first` on it swings on a chain."""
    h = w.h
    path = np.array(path, float)
    s = np.linspace(0, len(path) - 1, 24)
    c = np.stack([curve(np.c_[np.arange(len(path)), path], s)[:, i] for i in range(3)], 1)
    hw = np.interp(s / s[-1], np.linspace(0, 1, len(half)), half)
    e = np.linspace(-1, 1, 7)
    way = 1 if c[:, 2].mean() > (610 if w.him else 625) else -1
    v = h.XYZ(c[:, 0, None] + hw[:, None] * e, np.repeat(c[:, 1, None], 7, 1), c[:, 2, None] - way * 1.6 * e**2 * smooth(s, 1, 2)[:, None] + 1.0 * np.sin(e * 5) * smooth(s, 1.5, 3)[:, None]).reshape(-1, 3)
    f = quads(7, 24)
    nf = np.cross(v[f[60, 1]] - v[f[60, 0]], v[f[60, 2]] - v[f[60, 0]])
    f = f if nf[2] * way > 0 else f[:, ::-1]
    n = normals(v, f)
    rows = c[:, 1]
    knots = np.linspace(marks[0], marks[1], 4)
    bones = h.rig.chain(chain, [h.XYZ(*[np.interp(k, rows, c[:, i]) for i in range(3)]) for k in knots], parent)
    y = h.row(v)
    ww = h.rig.column(bones, parent, np.interp(y, [marks[0] - 12, marks[0] + 12, *((knots[:-1] + knots[1:]) / 2)[1:], marks[1]], np.arange(5)) * 0.999)
    k = smooth(y, marks[0] - 16, marks[0] + 6)[:, None]
    ww.w = near(h.rig, v, w.v, w.w, 10, w.arm < 0.05).w * (1 - k) + k * ww.w
    ww = ww.done()
    h.chart(name, *size, paint)
    h.put(name, v + n * off_ * 0.001, f, grid_uv(7, 24), name, ww, mat, n=n, keep=True)
    h.put(name + "b", v - n * off_ * 0.001, f[:, ::-1], grid_uv(7, 24), name, ww, mat, n=-n, keep=True)


def bells(w, col, low, inside, trim, table, hang=44, turn=1.95, mat="pale", more=None):
    """Wide sleeves that hang behind the wrist, each on a chain of its own."""
    h, S = w.h, w.h.S
    lobe = lambda a: np.clip(np.cos(a - turn), 0, 1) ** 2
    grow = lambda a, t: hang * smooth(t, 1.05, 1.95) ** 1.5 * lobe(a) + 1.2 * np.sin(a * 9) * smooth(t, 1.1, 1.7)

    def paint(q):
        a, t = q.uv[:, 0] * math.tau, q.t
        c = np.repeat(col[None], len(a), 0)
        c = mixed(c, low, 0.9 * smooth(np.sin(a * 9 - 0.9), 0.45, 0.52) * smooth(t, 1.05, 1.35))
        c = mixed(c, low, 0.8 * smooth(np.sin(a * 2 + t * 8), 0.8, 0.86) * smooth(t, 0.7, 0.85) * smooth(t, 1.25, 1.1))
        c = mixed(c, low, 0.6 * smooth(-q.n[:, 1], 0.34, 0.4) * (t < 1.2))
        if more:
            c = more(c, a, t)
        for at_, wd in ((1.915, 0.034), (1.835, 0.008)):
            c = mixed(mixed(c, h.INK, line(t - at_, wd + 0.005, 0.003) * 0.8), trim, line(t - at_, wd, 0.003))
        return c

    h.chart("bell", 800, 640, paint)
    h.chart("bellin", 200, 200, lambda q: mixed(inside, inside * 0.72, smooth(np.sin(q.uv[:, 0] * 50), 0.2, 0.4)))
    for s in "LR":
        c, _d, x, y, rx, ry = w.limb(s, [1.72])
        out = lambda q: c[0] + x[0] * math.cos(turn) * (rx[0] + q * S) + y[0] * math.sin(turn) * (ry[0] + q * S)
        g, up = h.rig, f"Bip_{s}_LowerArm"
        chain = g.chain(f"Sleeve_{s}_", [out(q) for q in (6, 20, 34)], up)
        for n in chain:  # it goes with the arm from the T pose to the drawing's stance
            g.BEND[n] = g.BEND[up]
            g.TPOSE[n] = g.TPOSE[up] + g.BEND[up].T @ (g.POSED[n] - g.POSED[up])

        def drape(ww, tt, a, chain=chain, up=up):
            free = smooth(tt, 1.2, 1.7) * smooth(lobe(a), 0.1, 0.5)
            ww.w *= (1 - free)[:, None]
            h.rig.column(chain, up, lobe(a) * 2.4 * smooth(tt, 1.1, 1.8), ww, free)

        w.tube("bell" + s, s, table, 44, "bell", grow, mat=mat, back="bellin", drape=drape)


def capelet(w, col, low, trim, reach=0.38, lift=4.6, mat="cool", more=None, edge=(236, 30)):
    """Close over both shoulders, a point before and behind."""
    arm = np.maximum(w.t, 0)
    lo = edge[0] + edge[1] * np.clip(1 - w.x / 34, 0, 1)
    g = np.minimum(np.minimum((lo - w.y) * 0.8, (reach - arm) * 90), w.y - 172)
    g = np.where((w.arm > 0.9) & (w.t > 0.6), -12, g)

    def paint(q):
        y, x = w.canon(q.p)
        c = shaded(q, col, low, 0.86)
        c = cut_folds(c, x, y, [[(24, 180), (34, 200), (40, 232), (30, 206)], [(46, 186), (56, 208), (60, 236), (51, 212)]], low, 0.8 * (q.arm < 0.1))
        c = mixed(c, trim, line(q.g - 6.4, 0.5) * (y > 200))
        return more(c, q, y, x) if more else c

    cap = "capecord"
    w.h.chart(cap, 32, 64, lambda q: mixed(np.repeat(trim[None], len(q.p), 0), trim * 0.78, 0.7 * smooth(-q.n[:, 1], 0.1, 0.2)))
    w.piped("capelet", g, lift, (900, 900), paint, mat, cap, thick=1.7, only=lambda c: len(c) > 30 and w.canon(c)[0].max() > 200)


def sun(c, x, y, big, tone, rays=8):
    """A small star with rays."""
    k, a = np.hypot(x, y), np.arctan2(x, -y)
    r = big * (0.34 + 0.66 * np.abs(np.cos(a * rays / 2)) ** 5)
    return mixed(c, tone, 1 - smooth(k - r, -0.3, 0.3))


def plate(w, q, k, edge, rim=1.7, tone=(IRON, IRON_LIT, IRON_LOW), trim=(GOLD, GOLD_LOW)):
    """Steel in two tones by where it looks, with a rim of brass `edge` px from its outline."""
    up = 0.62 * q.n[:, 1] - 0.5 * q.n[:, 2] - 0.2 * q.n[:, 0]
    c = mixed(tone[2], tone[0], smooth(up, -0.3, -0.22))
    c = mixed(c, tone[1], 0.85 * smooth(up, 0.42, 0.48))
    c = mixed(c, w.h.INK, line(edge - 2 * rim, 0.45) * 0.8)
    return mixed(c, mixed(trim[0], trim[1], smooth(up, 0.1, -0.1)), 1 - smooth(edge, 2 * rim - 0.4, 2 * rim))


def cuirass(w, low=322, lift=6.6, tone=(IRON, IRON_LIT, IRON_LOW), sign=None):
    """A breastplate and its back, over cloth."""
    h = w.h
    x, y, t = w.x, w.y, w.t
    over = np.interp(x, [0, 12, 24, 36, 48, 60], [214, 211, 203, 193, 189, 194])
    g = np.where(w.back < 0.5, y - over, y - 190 - 0.02 * x)
    g = np.minimum(g, np.where(t > -0.5, np.minimum((0.035 - t) * 109, 12), 12))
    g = np.minimum(g, (low + 13 * np.exp(-((x / 24) ** 2)) - y) * 0.9)

    def paint(q):
        y, x = w.canon(q.p)
        fr = 1 - smooth(q.n[:, 2], 0.0, 0.25)
        # Drawn, not modelled: the chest's upper plane in the light, its under side and the flanks in shade.
        c = mixed(np.repeat(tone[0][None], len(y), 0), tone[2], smooth(np.abs(q.n[:, 0]), 0.70, 0.75) * (y > 205))
        c = cut_folds(c, x, y, [[(4, 222), (22, 214), (44, 206), (58, 206), (52, 226), (34, 240), (14, 243), (4, 238)]], tone[1], 0.85 * fr)
        c = cut_folds(c, x, y, [[(2, 280), (12, 277), (28, 272), (44, 262), (60, 250), (74, 262), (60, 286), (44, 292), (26, 291), (10, 288)] if not w.him else [(2, 272), (24, 274), (44, 266), (62, 250), (74, 262), (58, 280), (30, 286), (4, 282)]], tone[2], 0.9 * fr)
        c = cut_folds(c, x, y, [[(30, 206), (52, 214), (56, 246), (46, 236), (36, 222)], [(8, 330), (14, 300), (18, 250), (22, 300), (18, 330)]], tone[2], 0.7 * (1 - fr))
        c = mixed(c, tone[1], 0.8 * fr * pen([(1.6, 226), (2.2, 262), (1.4, 316)], x, y, 1.1, 0.3))
        c = mixed(c, h.INK, 0.8 * line(x, 0.4) * fr)
        l = to_line_(x, y, [(6, 300), (24, 292), (44, 284), (60, 278)])
        c = mixed(c, h.INK, 0.7 * fr * (1 - smooth(l, 0.4, 0.8)))
        c = mixed(c, h.INK, 0.6 * (1 - fr) * line(x, 0.4))
        if sign is not None:
            c = sign(c, h.off(q.p) * np.where(x > 0, x / np.maximum(np.abs(h.off(q.p)), 1e-6), 1), y, fr)
        return c

    h.chart("rim", 32, 64, lambda q: mixed(np.repeat(GOLD[None], len(q.p), 0), GOLD_LOW, smooth(-q.n[:, 1], 0.0, 0.12)))
    w.piped("cuirass", g, lift, (1000, 1000), paint, "steel", "rim", thick=2.3, calm_=14)


def to_line_(x, y, pts):
    from kit import to_line
    return to_line(np.array(pts, float), x, y)


def lames(w, sides="LR", big=0.0, tone=(IRON, IRON_LIT, IRON_LOW), count=3):
    """Plates over the shoulder, each under the one above."""
    h, j = w.h, w.h.rig.POSED

    def lame(q):
        e = (1 - q.uv[:, 1]) * 26
        return plate(w, q, q.uv[:, 0] * 90, np.minimum(e, np.minimum(q.uv[:, 0], 1 - q.uv[:, 0]) * 95), 1.3, tone)

    h.chart("lame", 420, 130, lame)
    h.chart("lamein", 48, 48, lambda q: np.repeat(tone[2][None] * 0.7, len(q.uv), 0))
    arm = 11.0 if w.him else 1.2
    for s in sides:
        p0, d = j[f"Bip_{s}_UpperArm"], j[f"Bip_{s}_LowerArm"] - j[f"Bip_{s}_UpperArm"]
        sg = -1 if s == "L" else 1
        x = unit(np.cross(unit(d), P(0, 0, 1)))
        x, y = x if x[0] * sg > 0 else -x, P(0, 0, 1)
        for i, (t0, t1, r0, r1) in enumerate([(-0.13, 0.13, 11.0, 24.5), (0.07, 0.29, 21.5, 24.0), (0.23, 0.45, 20.0, 22.6)][:count]):
            u, k = np.meshgrid(np.linspace(-1.9, 1.9, 25), np.linspace(0, 1, 7))
            r0, r1 = r0 + arm * (0.35 if i == 0 else 1) + big * (0 if i == 0 else 0.4), r1 + arm + big
            rad = r0 + (r1 - r0) * np.sin(k * math.pi / 2) + 0.9 * k**4
            v = p0 + d * (t0 + (t1 - t0) * k + 0.05 * np.cos(u * 0.8) * k)[..., None] + (x * (np.cos(u) * rad)[..., None] + y * (np.sin(u) * rad * 1.08)[..., None]) * h.S
            p, f = v.reshape(-1, 3), quads(25, 7)
            f = outward(p, f, p0 + d * 0.15)
            ww = w.on(f"Bip_{s}_Shoulder", f"Bip_{s}_UpperArm") if i == 0 else w.on(f"Bip_{s}_UpperArm")
            h.put(f"lame{s}{i}", p, f, grid_uv(25, 7), "lame", ww(p), "steel")
            h.put(f"lame{s}{i}in", p - normals(p, f) * 0.0015, f[:, ::-1], grid_uv(25, 7), "lamein", ww(p), "liner")


def bracers(w, table, sides="LR", steel_=True, col=HIDE, low=HIDE_LOW, tone=(IRON, IRON_LIT, IRON_LOW)):
    """Round the forearm: steel on the outside, straps within, or plain hide."""
    h = w.h
    lo, hi = table[0][0], table[-1][0]

    def paint(q):
        a, t = q.uv[:, 0] * math.tau, q.t
        e = np.minimum(t - lo, hi - t) * 109
        inner = smooth(np.cos(a), -0.35, -0.5)
        hide = mixed(np.repeat(col[None], len(t), 0), low, 0.8 * smooth(-q.n[:, 1], 0.1, 0.2))
        for at_ in (0.3, 0.7):
            hide = mixed(hide, low * 0.8, line(t - lo - (hi - lo) * at_, 0.024, 0.004) * (1 if steel_ else 0.8))
            hide = mixed(hide, GOLD, line(t - lo - (hi - lo) * at_, 0.016, 0.004) * line(np.cos(a) - (-0.75 if steel_ else 0.6), 0.09, 0.03))
        c = mixed(plate(w, q, t * 60, e, 1.4, tone), hide, inner) if steel_ else hide
        return mixed(c, h.INK, line(np.cos(a) + 0.42, 0.03, 0.02) * 0.8 if steel_ else 0.7 * line(e - 3.2, 0.4))

    h.chart("bracer", 420, 420, paint)
    for s in sides:
        w.tube("bracer" + s, s, table, 28, "bracer", mat="steel" if steel_ else "warm")


def greaves(w, shape, rows, tone=(IRON, IRON_LIT, IRON_LOW)):
    """Steel over the boots' shins, a point over the knee."""
    h = w.h
    lo, hi = rows
    ro = np.concatenate([[lo, lo + 0.3], np.linspace(lo + 4, hi - 4, 10), [hi - 0.3, hi]])
    out = [-0.8, 2.4, *([3.0] * 10), 2.2, -0.6]

    def paint(q):
        y = q.fr
        e = np.minimum(y - lo, hi - y)
        c = plate(w, q, y, e, 1.6, tone)
        fr = 1 - smooth(q.n[:, 2], -0.1, 0.1)
        c = mixed(c, tone[1], 0.8 * line(q.fx - 1.4, 0.9, 0.4) * fr * (e > 6))
        c = mixed(c, h.INK, 0.75 * line(q.fx, 0.4) * fr * (e > 4))
        for at_ in (0.28, 0.68):  # straps behind
            c = mixed(c, HIDE_LOW, (1 - fr) * line(y - lo - (hi - lo) * at_, 3.4, 0.4) * smooth(q.n[:, 2], 0.25, 0.35))
        return c

    h.chart("greave", 520, 460, paint)
    for s, sg in (("L", 1), ("R", -1)):
        v, more = shape(ro, out, s, sg)
        a = np.linspace(0, math.tau, 41)
        up = 26 * np.exp(-((np.minimum(a, math.tau - a) / 0.62) ** 2))
        v[..., 1] += h.S * up * np.clip(1 - (ro - lo) / 26, 0, 1)[:, None]
        # Where it climbs over the knee it stands off it.
        v[..., 2] -= h.S * 0.10 * up * np.clip(1 - (ro - lo) / 26, 0, 1)[:, None]
        cen = np.repeat(v[:, :-1].mean(1), 41, 0)
        p, f = v.reshape(-1, 3), quads(41, len(ro))
        h.put("greave" + s, p, outward(p, f, cen[f].mean(1)), grid_uv(41, len(ro)), "greave", w.on(f"Bip_{s}_LowerLeg")(p), "steel", extra=more)


# ---------------------------------------------------------------- her mage

SNOW, SNOW_LOW, NIGHT, NIGHT_LOW, NIGHT_LIT, SKY, SKY_LOW, SLATE, SLATE_LOW = RGB(0xF4F1F4, 0xCFCADF, 0x33447E, 0x222D5C, 0x4C62A4, 0x8FB2DC, 0x6482B6, 0x3E4058, 0x2B2C42)


def mage(w):
    """A white robe over night blue: open before, wide sleeves, a capelet with the evening's stars."""
    h = w.h
    trousers(w, SLATE, SLATE_LOW, low=872)
    boots(w, (846, 860), NIGHT, NIGHT_LOW, NIGHT_LIT, top=846, fold=False)

    def dress(c, q, y, x, fr):
        c = mixed(c, h.INK, 0.6 * line(x, 0.35) * fr)
        for r0 in range(216, 345, 16):
            c = mixed(c, h.INK, (1 - smooth(np.hypot(x, y - r0), 1.9, 2.3)) * fr * 0.8)
            c = mixed(c, GOLD, (1 - smooth(np.hypot(x, y - r0), 1.4, 1.7)) * fr)
        return c

    shirt(w, NIGHT, NIGHT_LOW, mat="cool", more=dress)
    collar(w, "collar", NIGHT, NIGHT_LOW, GOLD, ((186, 172), (159, 155)), mat="cool")
    cord(w, GOLD, GOLD_LOW)
    torso(w, "robe", [(0, 356), (6, 340), (12, 300), (17, 262), (22, 226), (28, 196), (34, 168)], SNOW, SNOW_LOW, 3.8, "pale", thick=2.1, hole=0.50, more=lambda c, q, y, x, fr: mixed(c, SKY, line(q.g - 5.4, 0.7) * fr * (y < 345) * (q.arm < 0) * (x < 40)))
    bells(w, SNOW, SNOW_LOW, SKY_LOW, GOLD, [(0.24, 0.8), (0.42, 4.6), (0.55, 4.4), (0.8, 4.2), (1.1, 6), (1.4, 9.5), (1.7, 13), (1.94, 16)],
          more=lambda c, a, t: sun(mixed(mixed(c, NIGHT_LOW, line(t - 1.80, 0.065, 0.003)), NIGHT, line(t - 1.80, 0.060, 0.003)), ((a / math.tau * 16) % 1 - 0.5) * 12, (t - 1.79) * 109, 4.6, GOLD_LIT))

    HEM = 842.0

    def night(c, q, k, y, e):
        d = HEM - q.r
        blue = smooth(d, 12.6, 13.0) * (1 - smooth(d, 46, 46.4)) * np.where(k < 100, smooth(q.front, 12.6, 13.0), 1)
        c = mixed(c, h.INK, (line(d - 46.4, 0.5) + line(d - 12.8, 0.5)) * 0.6 * np.where(k < 100, q.front > 12.6, True))
        b = mixed(np.repeat(NIGHT[None], len(k), 0), NIGHT_LOW, 0.9 * smooth(np.sin(q.uv[:, 0] * math.tau * 4 - 0.3), 0.3, 0.4))
        x = (k % 14) - 7
        b = sun(b, x, d - 29 + 6 * np.where((k // 14) % 2 > 0, 1, -1), np.where((k // 14) % 2 > 0, 6.5, 4.0), GOLD_LIT)
        return mixed(c, b, blue)

    tails(w, SNOW, SNOW_LOW, SNOW * 1.02, GOLD, GOLD_LOW, hem=HEM, longer=lambda k: 22 * smooth(k, 0.1, 0.9) - 14 * np.exp(-k / 0.08), inside=SKY_LOW, amp=6.0, mat="pale", border=7.0, paint_more=night)

    def heaven(c, q, y, x):
        for sx, sy, big in ((10, 226, 4.6), (22, 206, 3.4), (34, 224, 5.0), (47, 206, 3.8), (15, 246, 3.2), (52, 226, 3.0), (4, 208, 2.6), (30, 190, 2.6)):
            c = sun(c, x - sx, y - sy, big, GOLD_LIT, 4)
        return c

    capelet(w, NIGHT, NIGHT_LOW, GOLD, more=heaven, lift=6.4)
    hold = w.hold(k=10)
    belt(w, hold, NIGHT, NIGHT_LOW, NIGHT_LIT, GOLD, buckle=False, wide=1.1)
    w.gem("clasp", (0, 196, 588), (0, 0.4, -0.92), 7, 7, hold)
    w.gem("moon", (0, 357, 554.5), (0, 0.0, -1), 9, 9, hold)

    def sash(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = mixed(np.repeat(SKY[None], len(x), 0), SKY_LOW, 0.85 * np.maximum(pen([(0.1, 0.0), (0.25, 0.45), (0.15, 0.9)], x, y, 0.16, 0.03), pen([(-0.7, 0.05), (-0.6, 0.5), (-0.7, 1.0)], x, y, 0.13, 0.03)))
        c = mixed(c, NIGHT, line(y - 0.90, 0.035, 0.003))
        c = sun(c, x * 9, (y - 0.90) * 260, 5.5, GOLD_LIT)
        return mixed(c, GOLD, np.maximum(line(y - 0.855, 0.005, 0.002), smooth(y, 0.985, 0.987)))

    banner(w, "sash", [(0, 358, 556), (0, 376, 554), (0, 410, 553), (0, 470, 554), (0, 540, 556), (0, 640, 558)], (6, 9, 11, 12, 13), (392, 620), "Bip_C_Hips", "Coat_Q_", sash, "cool", size=(200, 900))
    w.skin("mage")


# ---------------------------------------------------------------- her fighter

CRIM, CRIM_LOW, CRIM_LIT, BONE, BONE_LOW = RGB(0xA83A44, 0x742637, 0xC85A5A, 0xEADFCB, 0xC2AE96)


def quilt(c, x, y, low, k, step=9.0):
    """Stitched in slanting squares."""
    d = np.minimum(np.abs((x + y) % step - step / 2), np.abs((x - y) % step - step / 2))
    return mixed(c, low, k * (1 - smooth(d, 0.3, 0.6)))


def scales(w, col, low):
    """Strips of steel laced over a short skirt."""
    def more(c, q, k, y, e):
        on = (np.abs((k % 50) - 25) < 20) & (q.r > w.waist + 26) & (e > 13)
        u, v_ = (k % 50) - 25, (q.r - w.waist - 26) % 22
        s = mixed(np.repeat(IRON[None], len(k), 0), IRON_LOW, 0.9 * smooth(v_, 14, 14.6))
        s = mixed(s, IRON_LIT, 0.8 * (1 - smooth(v_, 4.6, 5.2)) * (u < 12))
        s = mixed(s, w.h.INK, np.maximum(line(v_ - 21.4, 0.7), line(np.abs(u) - 19.4, 0.5)) * 0.9)
        s = mixed(s, GOLD, 1 - smooth(np.hypot(np.abs(u) - 14, v_ - 9.5), 1.7, 2.1))
        return np.where(on[:, None], s, c)
    return more


def fighter(w):
    """Crimson quilted cloth, a breastplate, steel on shoulders, forearms and shins."""
    h = w.h
    trousers(w, DARK, DARK_LOW)
    shape = boots(w, None, DARK, DARK_LOW, DARK_LIT)
    greaves(w, shape, (736, 876))
    shirt(w, CRIM, CRIM_LOW, lift=2.4, mat="warm", more=lambda c, q, y, x, fr: quilt(c, x, y, CRIM_LOW, 0.7))
    collar(w, "collar", CRIM, CRIM_LOW, BONE, ((186, 172), (160, 156)), mat="warm")
    sleeves(w, CRIM, CRIM_LOW, DARK, DARK_LOW, [(0.22, 2.2), (0.5, 2.8), (1.0, 3.2), (1.24, 2.6), (1.80, 2.0), (1.90, 2.2)], full=0.15, mat="warm", bands=((0.52, 0.016, BONE), (1.12, 0.016, BONE)))
    cord(w, BONE, BONE_LOW)
    torso(w, "coat", [(0, 300), (60, 300)], CRIM, CRIM_LOW, 3.6, "warm", nape=296, low_=363, pipe=False, more=lambda c, q, y, x, fr: quilt(c, x, y, CRIM_LOW, 0.7))
    cuirass(w, sign=lambda c, x, y, fr: c)
    tails(w, CRIM, CRIM_LOW, CRIM_LIT, BONE, BONE_LOW, hem=500, longer=lambda k: 46 * smooth(k, 0.3, 1.0) - 8 * np.exp(-k / 0.06), inside=CRIM_LOW, amp=2.4, mat="warm", border=6.0, paint_more=scales(w, CRIM, CRIM_LOW))
    hold = w.hold(k=10)
    belt(w, hold, DARK, DARK_LOW, DARK_LIT, BONE_LOW)
    lames(w)
    bracers(w, [(1.24, 2.4), (1.26, 4.6), (1.5, 4.4), (1.80, 4.0), (1.83, 2.4)])
    w.skin("fighter")


# ---------------------------------------------------------------- his traveller

LINEN, LINEN_LOW, OLIVE, OLIVE_LOW, OLIVE_LIT, MUST, MUST_LOW, MUST_LIT, BARK, BARK_LOW, BARK_LIT, EARTH, EARTH_LOW = RGB(0xF0E6D4, 0xCFB9A2, 0x6A7350, 0x474F3A, 0x86905F, 0xDDA447, 0xA8702F, 0xF0C36C, 0x5E4134, 0x412B25, 0x7F5A44, 0x4B4240, 0x342D2E)


def his_traveller(w):
    """A long olive coat with its sleeves rolled, linen, a mustard scarf; a satchel on his hip."""
    h = w.h
    trousers(w, EARTH, EARTH_LOW)
    boots(w, (746, 772), BARK, BARK_LOW, BARK_LIT)
    shirt(w, LINEN, LINEN_LOW, lift=1.4, arm=0.06, more=lambda c, q, y, x, fr: mixed(c, h.INK, 0.6 * line(x, 0.35) * fr))
    sleeves(w, OLIVE, OLIVE_LOW, LINEN, LINEN_LOW, [(0.24, 0.6), (0.42, 4.2), (0.55, 3.8), (0.75, 3.0), (0.95, 3.0), (1.02, 4.8), (1.05, 5.4), (1.15, 5.2), (1.18, 3.4)], close=1.03, full=0.3, mat="cool")
    cord(w, MUST, MUST_LOW)

    def coat(c, q, y, x, fr):
        flap = np.interp(y, [170, 200, 260, 330, 352], [44, 38, 25, 14, 12])  # a turned-down edge
        c = mixed(c, OLIVE_LIT, 0.8 * fr * (1 - smooth(x - flap, -0.3, 0.3)) * (y < 345))
        c = mixed(c, h.INK, 0.8 * fr * line(x - flap, 0.4) * (y < 345))
        pocket = np.maximum(np.abs(x - 40) - 13, np.abs(y - 262) - 1.6)
        return mixed(mixed(c, h.INK, fr * (1 - smooth(pocket, 0.3, 0.7)) * 0.9), OLIVE_LIT, fr * (1 - smooth(pocket, -0.7, -0.3)))

    torso(w, "coat", [(0, 356), (5, 340), (9, 300), (14, 256), (20, 218), (28, 184), (36, 168)], OLIVE, OLIVE_LOW, 3.4, "cool", hole=0.50, more=coat)
    tails(w, OLIVE, OLIVE_LOW, OLIVE_LIT, MUST, MUST_LOW, hem=700, longer=lambda k: 26 * smooth(k, 0.1, 1.0) - 16 * np.exp(-k / 0.08), inside=LINEN_LOW, amp=3.4, mat="cool", border=5.5)
    hold = w.hold(k=10)
    belt(w, hold, BARK, BARK_LOW, BARK_LIT, LINEN_LOW)
    hung(w)
    scarf(w, hold, MUST, MUST_LOW, MUST_LIT, BARK)
    keep, w.v = w.v, w.own["v"]  # on the bare forearm
    bracers(w, [(1.36, 0.4), (1.38, 2.0), (1.6, 1.9), (1.84, 1.8), (1.86, 0.4)], steel_=False, col=BARK, low=BARK_LOW)
    w.v = keep


# ---------------------------------------------------------------- his mage

WINE, WINE_LOW, WINE_LIT, ASH, ASH_LOW, COAL, COAL_LOW, COAL_LIT = RGB(0x742C46, 0x4C1C34, 0x96455C, 0xDCD6DC, 0xAFA6BA, 0x34323E, 0x232230, 0x4E4B5C)


def his_mage(w):
    """A wine-red robe to the ankle, a stole with signs over both shoulders."""
    h = w.h
    trousers(w, COAL, COAL_LOW, low=872)
    boots(w, None, COAL, COAL_LOW, COAL_LIT, top=882)
    shirt(w, COAL, COAL_LOW, lift=1.4, arm=0.06, mat="cool")
    collar(w, "collar", WINE, WINE_LOW, GOLD, ((204, 184), (170, 160)), out=(3.0, 5.4), gap=0.16, mat="warm")
    cord(w, GOLD, GOLD_LOW)
    torso(w, "robe", [(0, 214), (6, 206), (14, 192), (24, 178), (36, 168)], WINE, WINE_LOW, 3.4, "warm", hole=0.50, more=lambda c, q, y, x, fr: mixed(c, h.INK, 0.7 * line(x, 0.4) * fr))
    bells(w, WINE, WINE_LOW, COAL_LIT, GOLD, [(0.24, 0.6), (0.42, 4.2), (0.55, 3.8), (0.8, 3.2), (1.1, 4), (1.4, 7), (1.7, 10.5), (1.94, 13)], hang=30, mat="warm")
    HEM = 836.0

    def border(c, q, k, y, e):
        d = HEM - q.r
        c = mixed(c, GOLD, line(d - 26, 0.9))
        x = (k % 12.5) - 6.25
        return mixed(c, GOLD, (1 - smooth(np.abs(np.abs(x) + np.abs(d - 18) * 0.9 - 3.6), 0.5, 0.9)) * (d > 12) * np.where(k < 100, q.front > 14, True))

    tails(w, WINE, WINE_LOW, WINE_LIT, GOLD, GOLD_LOW, hem=HEM, longer=lambda k: 0 * k - 8 * np.exp(-k / 0.08), inside=COAL_LIT, amp=4.6, mat="warm", border=7.0, paint_more=border)
    hold = w.hold(k=10)
    belt(w, hold, COAL, COAL_LOW, COAL_LIT, GOLD, buckle=False, wide=1.25)
    w.gem("seal", (0, 409, 534.4), (0, 0, -1), 10, 11, hold)

    def stole(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = mixed(np.repeat(ASH[None], len(x), 0), ASH_LOW, 0.8 * np.maximum(pen([(0.55, 0.0), (0.6, 0.45), (0.5, 1.0)], x, y, 0.13, 0.03), pen([(-0.2, 0.55), (-0.1, 0.75), (-0.25, 1.0)], x, y, 0.13, 0.03)))
        c = mixed(c, GOLD, np.maximum(line(np.abs(x) - 0.80, 0.045, 0.02), line(y - 0.965, 0.006, 0.002)))
        for i, r0 in enumerate((0.60, 0.68, 0.76, 0.84, 0.92)):  # signs, one under the other
            px, py = x * 11, (y - r0) * 470
            k = np.hypot(px, py)
            sign = line(k - 5, 0.8) if i % 2 == 0 else 1 - smooth(np.abs(np.abs(px) + np.abs(py) - 6), 0.8, 1.2)
            c = mixed(c, WINE, np.maximum(sign, 1 - smooth(k, 1.3, 1.7)))
        return c

    for s, sg in (("L", 1), ("R", -1)):
        banner(w, "stole" + s, [(sg * 36, 190, 630), (sg * 39, 186, 616), (sg * 37, 206, 562), (sg * 31, 240, 541.5), (sg * 25, 290, 537.5), (sg * 21, 350, 541), (sg * 20, 408, 533.5), (sg * 23, 440, 533), (sg * 27, 520, 534.5), (sg * 31, 600, 538), (sg * 34, 670, 542)], (10, 10.5, 11, 11.5, 12.5, 13.5), (446, 650), "Bip_C_Hips", f"Coat_Q{s}_", stole, "pale", size=(200, 1150))


# ---------------------------------------------------------------- his fighter

STORM, STORM_LOW, STORM_LIT, BRICK, BRICK_LOW = RGB(0x4A5668, 0x323B4C, 0x68778C, 0xB8463C, 0x7E2C30)
GUN = RGB(0x9396A2, 0xD0D3DB, 0x5B5E6E)


def his_fighter(w):
    """A quilted storm-grey coat, a dark breastplate, heavy shoulders, a red sash."""
    h = w.h
    trousers(w, DARK, DARK_LOW)
    shape = boots(w, None, DARK, DARK_LOW, DARK_LIT)
    greaves(w, shape, (744, 884), GUN)
    shirt(w, STORM, STORM_LOW, lift=1.8, mat="cool", more=lambda c, q, y, x, fr: quilt(c, x, y, STORM_LOW, 0.7))
    collar(w, "collar", STORM, STORM_LOW, BRICK, ((206, 186), (174, 164)), out=(2.4, 4.0), mat="cool")
    sleeves(w, STORM, STORM_LOW, DARK, DARK_LOW, [(0.22, 1.6), (0.5, 1.8), (1.0, 2.0), (1.24, 1.8), (1.80, 1.6), (1.90, 1.8)], full=0.15, mat="cool", bands=((0.58, 0.02, BRICK), (1.10, 0.02, BRICK)))
    cord(w, BRICK, BRICK_LOW)
    torso(w, "coat", [(0, 300), (90, 300)], STORM, STORM_LOW, 3.0, "cool", nape=296, low_=363, pipe=False, more=lambda c, q, y, x, fr: quilt(c, x, y, STORM_LOW, 0.7))
    cuirass(w, lift=6.0, tone=GUN)
    tails(w, STORM, STORM_LOW, STORM_LIT, BRICK, BRICK_LOW, hem=590, longer=lambda k: 34 * smooth(k, 0.3, 1.0) - 8 * np.exp(-k / 0.06), inside=STORM_LOW, amp=2.0, mat="cool", border=6.0, paint_more=scales(w, STORM, STORM_LOW))
    hold = w.hold(k=10)
    belt(w, hold, DARK, DARK_LOW, DARK_LIT, BONE_LOW)

    def sash(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = mixed(np.repeat(BRICK[None], len(x), 0), BRICK_LOW, 0.85 * np.maximum(pen([(0.1, 0.0), (0.25, 0.45), (0.15, 1.0)], x, y, 0.18, 0.03), pen([(-0.7, 0.05), (-0.6, 0.5), (-0.7, 1.0)], x, y, 0.13, 0.03)))
        return mixed(c, GOLD, np.maximum(line(y - 0.93, 0.007, 0.002), line(y - 0.96, 0.007, 0.002)))

    banner(w, "sash", [(0, 408, 541), (0, 424, 539), (0, 460, 535.5), (0, 520, 536.5), (0, 580, 539), (0, 640, 543)], (12, 14, 15, 16, 17), (446, 620), "Bip_C_Hips", "Coat_Q_", sash, "warm", size=(200, 700))
    lames(w, big=3.0, tone=GUN)
    bracers(w, [(1.22, 1.8), (1.24, 4.0), (1.5, 3.8), (1.82, 3.4), (1.85, 1.8)], tone=GUN)
