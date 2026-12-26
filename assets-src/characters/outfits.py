"""What the creator's heroes may wear (#155), over the base bodies: python3 assets-src/characters/seraphine.py <sheets> <out.vrm> --base --wear <traveller>

New designs, nobody's costume. Each garment is a part of its own (blouse, vest, skirts, belt, scarf, boots), so that its edges are geometry;
the skin under them is left out. `h` is the module of the builder: its tables, scale and pens. Everything counts in px of its sheet.
"""
import math

import numpy as np

from kit import P, Weights, curve, cut_along, cut_folds, ease, grid_uv, line, mixed, near, normals, outward, pen, quads, smooth, unit
from wardrobe import RGB, Tailor

SPRINGS = dict(Scarf=(0.7, 0.35, 0.4, 0.014, [0, 1]))


def materials(who):
    """A shade for warm cloth and hide, another for cool cloth: the shared one turns brown into violet."""
    return dict(warm=dict(name=f"{who}_Painted_Warm_CLOTH", shade=(0.84, 0.72, 0.72), outline=True), cool=dict(name=f"{who}_Painted_Cool_CLOTH", shade=(0.70, 0.74, 0.82), outline=True))


class Cutter(Tailor):
    """The body as cloth lies on it: it spans from breast to breast and from thigh to thigh."""

    def __init__(self, h, bv, bw, arm, b):
        super().__init__(h, bv, bw, arm, b)
        r, a, z, f = self.r, np.abs(self.o), self.z, b["f"]
        t = curve(h.TRUNK, r)
        self.back = back = smooth(z - (t[:, 1] + t[:, 2]) / 2, -6, 6)
        self.a = a
        v, trunk = bv.copy(), (arm < 0.1) & (back < 0.5)
        n = b["n"].copy()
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

    def skin(self, hidden):
        """Her own skin where no cloth hides it; `hidden(r, t)` for every point."""
        bv, b = self.bare
        self.h.bare_skin(bv, self.w, b, hidden(self.r, self.t)[b["f"]].all(1), shod=True)

    def piped(self, name, g, lift, size, paint, mat, pipe, thick=1.5, only=None):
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
            for _ in range(10):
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


def wear(which, h, bv, bw, arm, b):
    dict(traveller=traveller)[which](Cutter(h, bv, bw, arm, b))


def shaded(q, col, low, side=0.72):
    """Two clean tones: the sides turn away."""
    return mixed(np.repeat(col[None], len(q.p), 0), low, 0.55 * smooth(np.abs(q.n[:, 0]), side, side + 0.07))


# ---------------------------------------------------------------- her traveller

CREAM, CREAM_LOW, TEAL, TEAL_LOW, TEAL_LIT, SAND, SAND_LOW = RGB(0xF6EEE0, 0xDCC6B6, 0x3F6F68, 0x2A4C4F, 0x548A7E, 0xEBD9AE, 0xC4A574)
RUST, RUST_LOW, RUST_LIT, HIDE, HIDE_LOW, HIDE_LIT, UMBER, UMBER_LOW = RGB(0xCF6A42, 0x9C4233, 0xE88F60, 0x7C5038, 0x573428, 0xA06D4A, 0x4C4148, 0x362D36)

#        row   front edge (off, z), outermost (off, z), back edge (off, z): the vest's two skirts
TAILS = [[352, 5, 563, 60, 610, 0.8, 654], [366, 8, 562, 68, 611, 0.8, 658], [384, 13, 562, 78, 614, 0.8, 667], [404, 18, 562, 87, 617, 0.8, 677], [430, 24, 562.5, 95.5, 621, 0.8, 692], [456, 30, 563, 101.5, 624, 0.8, 700], [490, 37, 563.5, 108.5, 627, 1.0, 704], [540, 46, 565, 116, 630, 3, 708], [620, 61, 568, 125, 635, 7, 712]]
#        row   middle, half width, front, back: a boot, to its sole
BOOTS = [[738, 45.2, 30.6, 604.5, 675], [750, 45.2, 30.2, 605, 675.5], [772, 44.8, 28.6, 607, 674.5], [796, 44.2, 25.8, 609.5, 670.5], [820, 43.6, 22.8, 611, 666.5], [844, 43, 20.4, 612, 662.8], [868, 42.4, 18.8, 612.6, 660.6], [890, 42, 18.2, 612, 659.8], [904, 42, 18.2, 609, 660.6], [916, 42.2, 18.6, 602.5, 662], [928, 42.6, 19.4, 591.5, 663.6], [939, 43, 20.4, 577, 664.6], [948, 43.2, 21.4, 562.5, 665], [956, 43.4, 22.2, 548.5, 665], [962, 43.4, 22.6, 540, 664.8], [968, 43.4, 22.8, 536.6, 664.4]]


def trousers(w, top, low, col, low_col, seam):
    h, r, a = w.h, w.r, w.a

    def paint(q):
        y, x, fr = h.row(q.p), np.abs(h.off(q.p)), 1 - smooth(q.n[:, 2], -0.05, 0.2)
        c = shaded(q, col, low_col)
        c = cut_folds(c, x, y, [[(6, 446), (20, 450), (44, 440), (62, 424), (46, 446), (22, 457)], [(8, 462), (24, 462), (40, 470), (22, 469)], [(28, 640), (44, 650), (60, 642), (46, 657), (32, 652)], [(26, 668), (42, 674), (56, 668), (42, 681)]], low_col, 0.8 * fr)
        c = cut_folds(c, x, y, [[(4, 486), (24, 494), (52, 482), (70, 462), (54, 490), (26, 503)], [(24, 664), (42, 672), (60, 662), (44, 680)]], low_col, 0.8 * (1 - fr))
        return mixed(c, seam, 0.6 * line(np.abs(q.n[:, 2]), 0.03, 0.03) * (x > 50) * (y > 380))

    g = np.where(w.arm < 0.2, np.minimum(r - top, low - r), -12)
    w.shell("trousers", g, 2.0, (900, 900), paint, "warm")


def boots(w, table, cuff, col, low, lit, trim):
    """Boots of soft hide on a flat sole, turned down at the top."""
    h = w.h
    ro = np.concatenate([np.linspace(table[0][0], 890, 14), np.linspace(900, table[-1][0], 15)])

    def upper(q):
        y, z, x = h.row(q.p), h.zed(q.p), np.abs(h.off(q.p)) - 43
        fr = 1 - smooth(q.n[:, 2], -0.1, 0.15)
        c = mixed(np.repeat(col[None], len(y), 0), low, 0.6 * smooth(np.abs(q.n[:, 0]), 0.74, 0.8) * (y < 935))
        c = mixed(c, lit, 0.55 * fr * smooth(np.abs(x + 4), 6.5, 5.5) * smooth(y, 780, 800) * (1 - smooth(y, 870, 880)))
        side = smooth(np.abs(q.n[:, 0]), 0.3, 0.5)
        c = cut_folds(c, z, y, [[(612, 896), (628, 903), (648, 900), (630, 909)], [(604, 912), (622, 916), (640, 912), (622, 922)], [(612, 878), (626, 884), (644, 880), (628, 889)]], low, 0.8 * side)
        c = cut_folds(c, x, y, [[(-14, 890), (0, 899), (14, 891), (0, 905)], [(-15, 908), (0, 915), (15, 908), (0, 921)]], low, 0.8 * fr * (y < 925))
        # The seam round the toe, the strap over the instep.
        toe = 571 + 0.02 * x * x
        c = mixed(c, h.INK, 0.7 * line(z - toe, 0.5) * (y > 925))
        c = mixed(c, low, 0.5 * smooth(z, toe - 1, toe) * smooth(z, toe + 9, toe + 7) * (y > 925))
        s = (y - 926) + (z - 600) * 0.32
        c = mixed(c, h.INK, line(s, 5.2, 0.4) * 0.8)
        c = mixed(c, low * 0.9, line(s, 4.4, 0.3))
        return mixed(c, low * 0.8, smooth(y, 962, 963))

    h.chart("boot", 900, 620, upper)
    h.chart("sole", 160, 64, lambda q: mixed(low * 0.55, low * 0.8, line(h.row(q.p) - 971, 0.8)))
    h.chart("cuff", 520, 110, lambda q: mixed(mixed(mixed(lit, col, 0.7 * smooth(np.abs(q.n[:, 0]), 0.7, 0.76)), low, line(q.uv[:, 1] - 0.74, 0.03, 0.02) * 0.8), h.INK, 0.5 * line(h.off(q.p) * np.sign(h.off(q.p)) - 45, 0.4) * (q.n[:, 2] > 0)))
    for s, sg in (("L", 1), ("R", -1)):
        def held(p):
            y, z = h.row(p), h.zed(p)
            foot = smooth(y, 898, 932)
            toe = smooth(-z, -590, -574) * foot * smooth(y, 938, 962)
            return Weights(h.rig, len(p)).add(f"Bip_{s}_LowerLeg", 1 - foot).add(f"Bip_{s}_Foot", foot - toe).add(f"Bip_{s}_ToeBase", toe).done()

        def shape(rows, out):
            """The boot's rounds; toward the heel the foot is narrow."""
            v = h.rings(table, np.clip(rows, table[0][0], table[-1][0]), 40, sg, np.interp(rows, [900, 960], [1, 1.12]))
            m = h.X(sg * curve(table, np.clip(rows, table[0][0], table[-1][0]))[:, 0])[:, None]
            v[..., 0] = m + (v[..., 0] - m) * (1 - 0.24 * smooth(h.zed(v), 600, 655) * smooth(rows, 925, 958)[:, None])
            mid = v[:, :-1].mean(1)[:, None]
            v = v + unit((v - mid) * P(1, 0, 1)) * np.asarray(out, float)[:, None, None] * h.S
            v[..., 1] = h.Y(rows)[:, None]
            return v

        h.around("boot" + s, shape(ro, np.zeros(len(ro))), "boot", held, "warm")
        end = h.GROUND
        h.around("sole" + s, shape(np.array([966.4, 966.6, 968.4, end - 1, end - 0.05, end]), [-2, 1.4, 1.9, 1.9, 1.0, -8]), "sole", held, "warm")
        lo, hi = cuff
        rows = np.array([hi, hi - 0.4, (lo + hi) / 2, lo + 2.5, lo, lo + 0.5, lo + 8])
        v = shape(rows, [0.4, 3.4, 3.9, 3.6, 2.2, 0.4, -1.2])
        v[..., 1] += h.S * 3.5 * (np.cos(np.linspace(0, math.tau, 41)) * np.linspace(1, 0.6, 7)[:, None])  # lower behind than before
        h.around("cuff" + s, v, "cuff", held, "warm")


def sleeves(w, col, low, cuff, cuff_low, table, close=1.80):
    """Full sleeves, gathered into a cuff."""
    h = w.h
    pleat = lambda a, t: (1.4 * np.sin(a * 9 + 1.2 * np.sin(a * 3))) * smooth(t, 1.1, 1.6) * (1 - smooth(t, 1.76, 1.8)) + 0.6 * np.sin(a * 7) * smooth(t, 0.25, 0.4) * (1 - smooth(t, 0.5, 0.8))

    def paint(q):
        a, t = q.uv[:, 0] * math.tau, q.t
        c = np.repeat(col[None], len(a), 0)
        c = mixed(c, low, 0.75 * smooth(np.sin(a * 9 + 1.2 * np.sin(a * 3) - 1.0) - 1.5 * (1 - smooth(t, 1.2, 1.7)), 0.42, 0.5) * (t < close))
        c = mixed(c, low, 0.7 * smooth(np.sin(a * 2 + t * 8), 0.8, 0.86) * smooth(t, 0.75, 0.85) * smooth(t, 1.2, 1.1))  # at the bend
        c = mixed(c, low, 0.75 * smooth(-q.n[:, 1], 0.30, 0.36))
        on = t > close + 0.004
        c = np.where(on[:, None], mixed(np.repeat(cuff[None], len(a), 0), cuff_low, 0.7 * smooth(-q.n[:, 1], 0.0, 0.1)), c)
        return mixed(c, h.INK, 0.6 * line(t - close - 0.004, 0.004, 0.004))

    h.chart("sleeve", 640, 760, paint)
    h.chart("sleevein", 64, 64, lambda q: np.repeat(low[None] * 0.8, len(q.uv), 0))
    for s in "LR":
        w.tube("sleeve" + s, s, table, 40, "sleeve", pleat, mat="pale", back="sleevein")


def traveller(w):
    h, r, o, z, t, a, back = w.h, w.r, w.o, w.z, w.t, w.a, w.back
    trousers(w, 356, 752, UMBER, UMBER_LOW, h.INK)
    boots(w, BOOTS, (740, 764), HIDE, HIDE_LOW, HIDE_LIT, SAND)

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
    tails(w)
    belt(w, hold)
    scarf(w, hold)
    w.skin(lambda r, t: np.where(t < 0, r > 178, t < 1.82))


def tails(w):
    """The vest's skirts, open before: two halves on the bones OpenCoat.ts slides aside for a raised thigh."""
    h, NU, NV, TOP, HEM = w.h, 25, 15, 352.0, 582.0
    k_, r_ = np.meshgrid(np.linspace(0, 1, NU), np.concatenate([np.linspace(TOP, 430, 6), np.linspace(450, HEM, NV - 6)]))
    longer = lambda k: 118 * smooth(k, -0.10, 0.95) - 84 - 10 * np.exp(-k / 0.06)  # short before, falling away to the back

    side = 0

    def surface(k, r):
        r = np.asarray(r, float) + longer(k) * smooth(r, 430, HEM)
        xf, zf, xs, zs, xb, zb = np.moveaxis(curve(TAILS, r), -1, 0)
        m, e = 0.46, 0.80
        a, b = np.clip(k / m, 0, 1) * math.pi / 2, np.clip((k - m) / (1 - m), 0, 1) * math.pi / 2
        x = np.where(k < m, xf + (xs - xf) * np.sin(a) ** e, xb + (xs - xb) * np.cos(b) ** e)
        z = np.where(k < m, zs - (zs - zf) * np.cos(a) ** e, zs + (zb - zs) * np.sin(b) ** e)
        d = 4.2 * smooth(r, 380, 560) * np.sin(k * math.tau * 4 + 0.6)
        # Behind, the halves lie one over the other down to the seat, then part.
        lap = smooth(k, 0.86, 1.0) * (1 - smooth(r, 470, 560))
        return x + d * np.sin(np.pi * k) - 4.5 * lap, z - d * np.cos(np.pi * k) + side * 1.1 * lap, r

    cols, down = np.linspace(0.03, 0.97, 5), (440, 490, 540, 578)
    KNOTS = [404, 425, 468, 520, 562]

    def paint(q):
        k, y = q.uv[:, 0] * 200, q.r
        c = np.repeat(TEAL[None], len(k), 0)
        fold = np.sin(q.uv[:, 0] * math.tau * 4 + 0.6 - 0.9)
        c = cut_folds(c, k, y, [[(x - wd, 600), (x + wd, 600), (x + wd * 0.6, 500), (x + sl, top), (x - wd * 0.5, 510)] for x, wd, sl, top in ((36, 9, -3, 392), (84, 11, -4, 380), (134, 10, -4, 400), (180, 9, -2, 385))], TEAL_LOW, 0.9)
        c = cut_folds(c, k, y, [[(x - 4, 350), (x + 5, 350), (x + 1, 440)] for x in (18, 60, 108, 158)], TEAL_LOW, 0.8)
        c = cut_folds(c, k, y, [[(x - wd, 600), (x + wd, 600), (x + wd * 0.5, 510), (x, 430), (x - wd * 0.6, 520)] for x, wd in ((14, 5), (60, 6), (110, 6), (160, 5))], TEAL_LIT, 0.65)
        c = mixed(c, TEAL_LOW * 0.72, 1 - smooth(y, 371, 374))  # the belt's shade
        e = np.minimum(HEM - y, np.where(k < 100, q.front, 1e3))
        c = mixed(c, h.INK, line(e - 8.6, 0.45) * 0.8)
        c = mixed(c, mixed(SAND, SAND_LOW, 0.7 * smooth(fold, 0.2, 0.35)), 1 - smooth(e, 8.1, 8.5))
        c = mixed(c, SAND_LOW, line(e - 12.4, 0.7, 0.3))
        return mixed(c, h.INK, line(q.back, 0.5) * (y < 500) * 0.8)

    h.chart("tails", 1000, 620, paint)
    h.chart("tailsin", 220, 220, lambda q: mixed(SAND_LOW, SAND_LOW * 0.72, np.maximum(smooth(np.sin(q.uv[:, 0] * 25), 0.2, 0.4) * 0.8, smooth(q.r, 500, 400))))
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
            flap = h.rig.chain(f"Flap_{s}s{i}_", [at_(400)], "Bip_C_Hips")
            names.append(flap + h.rig.chain(f"Coat_{s}{i}_", [at_(y) for y in down], flap[0]))
        ww = Weights(h.rig, len(v))
        d, g = np.interp(r_.ravel(), KNOTS, np.arange(5)), np.interp(k_.ravel(), cols, np.arange(5))
        for i in range(5):
            h.rig.column(names[i], "Bip_C_Hips", d, ww, np.clip(1 - np.abs(g - i), 0, 1))
        # At the waist it goes with the body; behind down to the seat, or a leg that swings back comes through.
        seat = smooth(k_.ravel(), 0.42, 0.72)
        top = smooth(r_.ravel(), 362 + 36 * seat, 392 + 108 * seat)[:, None]
        ww.w = near(h.rig, v, w.v, w.w, 16, w.arm < 0.05).w * (1 - top) + top * ww.w
        ww = ww.done()
        uv = np.stack([k_.ravel(), (r_.ravel() - TOP) / (HEM - TOP)], 1)
        h.put("tails" + s, v, f, uv, "tails", ww, "cool", n=n, extra=more, keep=True)
        deep = 0.0004 + 0.0024 * smooth(np.minimum(np.minimum(more["front"], more["back"]), HEM - more["r"]), 0, 4)
        h.put("tailsin" + s, v - n * deep[:, None], f[:, ::-1], uv, "tailsin", ww, "liner", n=-n, extra=more, keep=True)


def belt(w, hold):
    h = w.h
    prof = [(345, -3), (345.4, 3.4), (347, 5.0), (357, 5.6), (367, 5.4), (369, 4.0), (369.6, -2)]
    v = h.rings(h.GIRDLE, np.clip([y for y, _ in prof], 334, 369), 56, square=1.12)
    out = unit((v - P(0, 0, h.Z(609))) * P(1, 0, 1))
    v = v + out * np.array([k for _, k in prof])[:, None, None] * h.S
    v[..., 1] = h.Y(np.array([y for y, _ in prof]))[:, None]

    def hide(q):
        y, x = h.row(q.p), h.off(q.p)
        c = mixed(np.repeat(HIDE[None], len(y), 0), HIDE_LOW, 0.7 * smooth(np.abs(q.n[:, 0]), 0.75, 0.81))
        c = mixed(c, HIDE_LIT, 0.8 * line(y - 349.4, 0.7))
        c = mixed(c, SAND_LOW, 0.9 * np.maximum(line(y - 352, 0.35), line(y - 364, 0.35)) * (np.sin(np.arctan2(x, h.zed(q.p) - 609) * 90) > -0.3))
        return mixed(c, h.INK, 0.7 * line(y - 367.6, 0.4))

    h.chart("belt", 1200, 110, hide)
    h.around("belt", v, "belt", hold, "warm")
    # The buckle: a square ring of brass with its tongue.
    c, n = h.XYZ(0, 357.2, 551.8), P(0, 0.02, -1)
    a = np.linspace(0, math.tau, 33)
    sq = lambda e: np.sign(e) * np.abs(e) ** 0.45
    prof2 = [(0.60, -1.5), (0.62, 1.4), (0.80, 2.4), (0.98, 1.4), (1.0, -1.5)]
    v = np.stack([c + h.S * (sq(np.sin(a))[:, None] * P(-13.5, 0, 0) * k + sq(np.cos(a))[:, None] * P(0, 12.5, 0) * k + n * q) for k, q in prof2])
    brass = lambda q: mixed(mixed(h.GOLD, h.GOLD_LIT, smooth(q.n[:, 1] - 0.4 * q.n[:, 2], 0.5, 0.6)), h.GOLD_LOW, smooth(-q.n[:, 1], 0.2, 0.3))
    h.chart("brass", 128, 64, brass)
    p, f = v.reshape(-1, 3), quads(33, 5)
    ring = np.repeat((c + h.S * (sq(np.sin(a))[:, None] * P(-10.8, 0, 0) + sq(np.cos(a))[:, None] * P(0, 10, 0)))[None], 5, 0).reshape(-1, 3)
    one = lambda p: hold(np.repeat(c[None], len(p), 0))
    h.put("buckle", p, outward(p, f, ring[f].mean(1)), grid_uv(33, 5), "brass", one(p), "gold")
    tongue(h, "tongue", [(-9.5, 357.2, 548.4), (10.5, 357.2, 548.2)], 1.3, 1.0, "brass", one)

    # A second strap, aslant over the right hip, and the pouch that hangs from it.
    ang = np.linspace(0, math.tau, 57)
    slope = 377 - 11 * np.sin(ang - 0.35)  # lower on her right
    tab = np.array([curve(TAILS, np.array(float(y))) for y in slope])
    x = tab[:, 2] * np.sign(np.sin(ang)) * np.abs(np.sin(ang)) ** 0.84
    zf, zb = tab[:, 1], tab[:, 5]
    zz = (zf + zb) / 2 - (zb - zf) / 2 * np.sign(np.cos(ang)) * np.abs(np.cos(ang)) ** 0.84
    mid = h.XYZ(x, slope, zz)
    away = unit((mid - P(0, 0, h.Z(612)) - mid * P(0, 1, 0)) * P(1, 0, 1))
    sec = [(-4.6, 1.0), (-4.2, 3.6), (0, 4.4), (4.2, 3.6), (4.6, 1.0)]
    v = np.stack([mid + away * k * h.S + P(0, -y * h.S, 0) for y, k in sec])
    h.chart("strap", 1100, 60, lambda q: mixed(mixed(np.repeat(HIDE_LOW[None], len(q.uv), 0), HIDE, line(q.uv[:, 1] - 0.5, 0.26, 0.04)), h.GOLD, (np.abs((q.uv[:, 0] * 60) % 1 - 0.5) < 0.12) * line(q.uv[:, 1] - 0.5, 0.09, 0.03) * (np.abs(q.uv[:, 0] - 0.85) < 0.1)))
    hips = w.on("Bip_C_Hips")
    h.around("strap", v, "strap", hips, "warm")
    pouch(w, "pouch", 0.735, (23, 27, 10), hips, mid, away, ang)


def tongue(h, name, ends, wide, thick, chart, w):
    a, b = h.XYZ(*ends[0]), h.XYZ(*ends[1])
    d = unit(b - a)
    s1, s2 = P(0, 1, 0), P(0, 0, -1)
    u = np.linspace(0, math.tau, 9)
    v = np.stack([a + (b - a) * k + h.S * m * (np.cos(u)[:, None] * s1 * wide + np.sin(u)[:, None] * s2 * thick) for k, m in ((0, 0.01), (0, 1), (1, 0.8), (1, 0.01))])
    p, f = v.reshape(-1, 3), quads(9, 4)
    h.put(name, p, outward(p, f, (a + b) / 2), grid_uv(9, 4), chart, w(p), "gold")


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
        return mixed(mixed(c, h.INK, (1 - smooth(np.hypot(across * wd / 2, k - 13.2), 2.4, 2.9)) * front), h.GOLD, (1 - smooth(np.hypot(across * wd / 2, k - 13.2), 1.7, 2.1)) * front)

    h.chart(name, 340, 220, hide)
    c = at_ + n * h.S * (deep / 2 + 2.6)
    h.put(name, p, outward(p, f, np.stack([np.full(len(f), c[0]), p[f][..., 1].mean(1), np.full(len(f), c[2])], 1)), grid_uv(29, 9), name, weight(p), "warm")


def scarf(w, hold):
    """Wound twice round the neck, one end down her back."""
    h, S = w.h, w.h.S
    NA, NB = 65, 19
    a = np.linspace(0, math.tau, NA)
    b = np.linspace(0, math.tau, NB)

    def cloth(q):
        u, k = q.uv[:, 1], q.uv[:, 0] * math.tau
        tw = np.sin(k * 3 + u * math.tau * 2 + 0.8 * np.sin(u * math.tau * 3))
        c = mixed(np.repeat(RUST[None], len(u), 0), RUST_LOW, 0.9 * smooth(tw, 0.52, 0.6))
        c = mixed(c, RUST_LIT, 0.7 * smooth(-tw, 0.78, 0.85) * smooth(q.n[:, 1], -0.1, 0.1))
        return mixed(c, RUST_LOW, 0.9 * smooth(-q.n[:, 1], 0.45, 0.52))

    h.chart("scarf", 260, 1000, cloth)
    # half width, front, back (px from the neck's middle), row before and behind, thick across and tall
    for name, wd, fr, bk, r0, r1, thick, tall, ph in (("scarf0", 23.5, 26, 27, 169, 163, 7.6, 8.6, 0.0), ("scarf1", 30, 37, 29, 187, 174, 8.6, 10.5, 1.7)):
        zc = 629
        mid = h.XYZ(wd * np.sin(a), r0 + (r1 - r0) * (1 - np.cos(a)) / 2, zc - np.where(np.cos(a) > 0, fr, bk) * np.cos(a))
        out = unit((mid - h.XYZ(0, 0, zc)) * P(1, 0, 1))
        lean = 0.35 * (1 + np.cos(a)) / 2  # before, the roll lies on the chest
        o1 = out * np.cos(lean)[:, None] - P(0, 1, 0) * np.sin(lean)[:, None]
        u1 = out * np.sin(lean)[:, None] + P(0, 1, 0) * np.cos(lean)[:, None]
        fat = 1 + 0.10 * np.sin(b[None] * 3 + a[:, None] * 2 + ph + 0.8 * np.sin(a[:, None] * 3)) + 0.06 * np.sin(a[:, None] * 5 + ph)
        w.sweep(name, mid, (np.cos(b)[None] * thick * fat * S)[..., None] * o1[:, None], (np.sin(b)[None] * tall * fat * S)[..., None] * u1[:, None], NB, "scarf", hold, "warm")
    # The end that hangs: over the left shoulder blade, on a chain of its own.
    line_ = np.array([(17, 168, 655), (21, 182, 667), (24, 205, 676), (26, 240, 678), (28, 285, 676), (30, 330, 676), (32, 372, 681)], float)
    s = np.linspace(0, len(line_) - 1, 22)
    c = np.stack([curve(np.c_[np.arange(len(line_)), line_], s)[:, i] for i in range(3)], 1)
    half = np.interp(s / s[-1], [0, 0.12, 0.5, 1], [6, 9.5, 12.5, 15.5])
    e = np.linspace(-1, 1, 9)
    chain = h.rig.chain("Scarf_", [h.XYZ(*c[i]) for i in (3, 8, 13, 18)], "Bip_C_UpperChest")
    ww = lambda p: h.rig.column(chain, "Bip_C_UpperChest", np.interp(h.row(p), [175, 215, 262, 310, 350], np.arange(5)) * 0.999).done()

    def tail(q):
        x, y = q.uv[:, 0] * 2 - 1, q.uv[:, 1]
        c = mixed(np.repeat(RUST[None], len(x), 0), RUST_LIT, 0.5 * pen([(-0.55, 0.1), (-0.5, 0.5), (-0.62, 0.95)], x, y, 0.12, 0.03))
        c = mixed(c, RUST_LOW, 0.85 * np.maximum(pen([(0.05, 0.0), (0.2, 0.45), (0.12, 0.9)], x, y, 0.16, 0.03), pen([(0.75, 0.05), (0.72, 0.5), (0.8, 1.0)], x, y, 0.12, 0.03)))
        for at_, wd in ((0.86, 0.012), (0.90, 0.006), (0.82, 0.006)):
            c = mixed(c, SAND, line(y - at_, wd, 0.003))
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
