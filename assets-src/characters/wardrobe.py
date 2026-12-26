"""Seraphine's other clothes, on the body, bones and paint of seraphine.py: python3 assets-src/characters/seraphine.py <sheets> <out.vrm> --outfit <base|field|town|ritual>

  base    the mannequin: the closed body in a plain fitted underlayer. Every outfit is built over it, and none over another.
  field   oiled leather and brushed steel, panels cut to mid-thigh: for the road and for fighting.
  town    a pleated skirt open at her left, silk sleeves gathered at the wrist, a jabot.
  ritual  floor-long panels, tabards before and behind, wide sleeves, a mantle and the halo.

`h` is the module of the builder: its tables, scale and pens. Everything counts in px of sheet 02, as there.
"""
import math

import numpy as np

from kit import P, Weights, curve, cut_along, grid_uv, near, normals, outward, quads, smooth, unit

RGB = lambda *q: [np.array([c >> 16 & 255, c >> 8 & 255, c & 255], float) for c in q]
STEEL, STEEL_LIT, STEEL_LOW, LEATHER, LEATHER_LOW, SILK, SILK_LOW = RGB(0x9A93A8, 0xDCD8E6, 0x5C546E, 0x4A2C3E, 0x2E1A2B, 0xD9CFE8, 0xAE9DCB)
GOLD, GOLD_LIT, GOLD_LOW = RGB(0xE8C27C, 0xF8E3AC, 0xC0904A)
JEWEL, JEWEL_LIT, JEWEL_LOW = RGB(0x3FA9AE, 0xC4F2EA, 0x17566B)

# What the shared paint is mixed from, and how far down the coat's panels hang (a row; none: no coat).
LOOK = dict(
    base=dict(paint={}, hem=None),
    field=dict(paint=dict(PLUM=0x7E3C62, PLUM_LOW=0x582A4A, CORSET=0x4A2C3E, LEG=0x33253C, BOOT=0x3E2636, WRAP=0x4E2E42, BELT=0x3A222E), hem=650.0),
    town=dict(paint=dict(PLUM=0x98447B, PLUM_LOW=0x713261, CORSET=0x43284F), hem=None),
    ritual=dict(paint=dict(PLUM=0x6A3478, PLUM_LOW=0x4A2459, VIOLET=0x35204A, CORSET=0x35204A, WRAP=0x3E2450), hem=948.0),
)


class Tailor:
    """The body to be dressed, and the ways a garment is made on it."""

    def __init__(self, h, bv, bw, arm, b):
        self.h, self.v, self.w, self.arm, self.b = h, bv, bw, arm, b
        self.rig, self.t = h.rig, b["along"]
        self.r, self.o, self.z = h.row(bv), h.off(bv), h.zed(bv)

    def hold(self, only=None, k=8):
        only = self.arm < 0.05 if only is None else only
        return lambda p: near(self.rig, p, self.v, self.w, k, only).done()

    def on(self, *names):
        """Fixed to one bone, or shared evenly by a few."""
        def w(p):
            q = Weights(self.rig, len(p))
            for n in names:
                q.add(n, 1 / len(names))
            return q.done()
        return w

    def shell(self, name, g, lift, size, paint, mat="cloth", even=False):
        """A close garment: the skin pushed out by `lift` px, cut where `g` (px within its outline) passes zero. Its edge comes down to the body, unless it is `even`."""
        b, h = self.b, self.h
        f = b["f"][(g[b["f"]] > -12).any(1)]
        g = np.clip(g, -12, 12)
        ext = np.concatenate([b["uv"], b["n"], g[:, None], self.t[:, None], self.w], 1)
        v = self.v + b["n"] * (0.6 + (lift - 0.6) * (np.ones(len(g)) if even else smooth(g, 0.2, 2.2)))[:, None] * h.S
        v, w, f = cut_along(v, ext, f, g)
        lo, hi = w[:, :2].min(0), w[:, :2].max(0)
        ww = Weights(self.rig, len(v))
        ww.w[:, : self.w.shape[1]] = w[:, 7:]
        h.chart(name, *size, paint)
        h.put(name, v, f, (w[:, :2] - lo) / (hi - lo), name, ww.done(), mat, n=unit(w[:, 2:5]), extra=dict(g=w[:, 5], arm=w[:, 6]))

    def limb(self, s, ts):
        """The arm of side `s` at places `ts` (0 shoulder, 1 elbow, 2 wrist): middle, along, out, back, half breadths, m."""
        j, sg = self.rig.POSED, -1 if s == "L" else 1
        a, e, w = (j[f"Bip_{s}_{n}"] for n in ("UpperArm", "LowerArm", "Hand"))
        out = []
        for t in ts:
            p = a + (e - a) * t if t < 1 else e + (w - e) * (t - 1)
            d = unit(unit(e - a) * (1 - smooth(t, 0.8, 1.2)) + unit(w - e) * smooth(t, 0.8, 1.2))
            x = unit(np.cross(d, P(0, 0, 1)) * -sg)  # away from her side
            x = x if x[0] * sg > 0 else -x
            y = np.cross(d, x)
            y = y if y[2] > 0 else -y
            q = min(max(t, 0.3), 1.95)
            m = (np.abs(self.t - q) < 0.06) & (self.v[:, 0] * sg > 0)
            c = a + (e - a) * q if q < 1 else e + (w - e) * (q - 1)
            u, k = (self.v[m] - c) @ x, (self.v[m] - c) @ y
            out.append((p + x * (u.min() + u.max()) / 2 + y * (k.min() + k.max()) / 2, d, x, y, np.ptp(u) / 2, np.ptp(k) / 2))
        return [np.array(q) for q in zip(*out)]

    def tube(self, name, s, table, nu, chart, grow=None, ease=0.0, mat="cloth", back="", drape=None):
        """A sleeve: `table` rows of place on the arm and px off it. `grow(a, t)`: more px by the turn a (0 outward, pi/2 behind)."""
        h = self.h
        ts = np.concatenate([np.linspace(a[0], b[0], 5)[:-1] for a, b in zip(table, table[1:])] + [[table[-1][0]]])
        c, _d, x, y, rx, ry = self.limb(s, ts)
        a = np.linspace(0, math.tau, nu + 1)[None]
        more = curve(table, ts)[:, :1] + (grow(a, ts[:, None]) if grow else 0)
        v = c[:, None] + x[:, None] * (np.cos(a) * (rx[:, None] + more * h.S))[..., None] + y[:, None] * (np.sin(a) * (ry[:, None] + more * h.S))[..., None]
        p, f = v.reshape(-1, 3), quads(nu + 1, len(ts))
        f = outward(p, f, np.repeat(c, nu + 1, 0)[f].mean(1))
        n, uv = normals(p, f), grid_uv(nu + 1, len(ts))
        arm = (self.t > 0.02) & (self.v[:, 0] * (-1 if s == "L" else 1) > 0)
        w = near(self.rig, p, self.v, self.w, 10, arm)
        if drape:
            drape(w, np.repeat(ts, nu + 1), np.tile(a[0], len(ts)))
        w = w.done()
        h.put(name, p, f, uv, chart, w, mat, n=n, extra=dict(t=np.repeat(ts, nu + 1)))
        if back:
            h.put(name + "in", p - n * 0.0022, f[:, ::-1], uv, back, w, "liner", n=-n)
        return ts

    def gem(self, name, at, way, wide, tall, w, jewel=True):
        """A jewel in a ring of gold that looks along `way`; at (off, row, z)."""
        h = self.h
        n = unit(np.array(way, float))
        c, s1 = h.XYZ(*at), unit(np.cross(n, P(0, 1, 0)))
        s2 = np.cross(n, s1)
        prof = [(0.01, 0.52), (0.35, 0.48), (0.62, 0.32), (0.72, 0.2), (0.78, 0.34), (0.92, 0.34), (1.0, 0.16), (1.02, -0.25)]
        a = np.linspace(0, math.tau, 25)
        v = np.stack([c + h.S * (np.sin(a)[:, None] * s1 * wide * k + np.cos(a)[:, None] * s2 * tall * k + n * min(wide, tall) * q) for k, q in prof])
        p = v.reshape(-1, 3)
        u = np.stack([np.outer([k for k, _ in prof], np.sin(a)).ravel(), np.outer([k for k, _ in prof], np.cos(a)).ravel()], 1)

        def paint(q):
            x, y = (q.uv.T - 0.5) * 2.06
            k = np.hypot(x, y)
            m = h.mixed
            stone = m(m(JEWEL_LOW, JEWEL, smooth(y, 0.35, -0.3)), JEWEL_LIT, 1 - smooth(np.hypot((x + 0.22) / 0.2, (y - 0.26) / 0.13), 0.8, 1.1))
            band = m(m(GOLD, GOLD_LIT, smooth(y - x * 0.5, 0.1, 0.8) * 0.8), GOLD_LOW, smooth(x * 0.5 - y, 0.3, 0.9) * 0.7)
            return m(np.where((k < 0.7)[:, None] & jewel, stone, band), h.INK, h.line(k - 0.7, 0.03, 0.02) * 0.85)

        h.chart(name, 96, 96, paint)
        h.put(name, p, outward(p, quads(25, len(prof)), c - n * 0.02), u / 2.06 + 0.5, name, w(p), getattr(self, "gold", "gold"))

    def strip(self, name, line_, wide, chart, w):
        """A band of cloth along points (off, row, z), seen from both sides."""
        h = self.h
        q = np.array(line_, float)
        t = np.linspace(0, len(q) - 1, 14)
        c = np.stack([np.interp(t, np.arange(len(q)), q[:, i]) for i in range(3)], 1)
        c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
        k, e = np.interp(t / t[-1], np.linspace(0, 1, len(wide)), wide)[:, None], np.linspace(-1, 1, 5)
        for sd in (1, -1):
            p = h.XYZ(c[:, 0, None] + k * e, np.repeat(c[:, 1, None], 5, 1), c[:, 2, None] + 1.4 * e**2 - 0.7 * sd).reshape(-1, 3)
            f = quads(5, 14)
            nf = np.cross(p[f[0, 1]] - p[f[0, 0]], p[f[0, 2]] - p[f[0, 0]])
            h.put(f"{name}{sd}", p, f if (nf[2] < 0) == (sd > 0) else f[:, ::-1], grid_uv(5, 14), chart, w(p))


def dress(which, h, bv, bw, arm, b):
    dict(base=lambda _: None, field=field, town=town, ritual=ritual)[which](Tailor(h, bv, bw, arm, b))


def underlayer(h):
    """The mannequin's paint: a plain, opaque, close knit from the neck to the wrists and into the boots."""
    KNIT, KNIT_LOW = RGB(0x54445F, 0x3E3148)

    def paint(q):
        r, o, z, t = h.row(q.p), h.off(q.p), h.zed(q.p), q.arm
        a = np.abs(o)
        c = np.repeat(KNIT[None], len(r), 0)
        c = h.mixed(c, KNIT_LOW, 0.8 * smooth(np.abs(q.n[:, 0]), 0.72, 0.8) * (t < 0))
        c = h.mixed(c, h.INK, 0.5 * h.line(z - 622, 0.4) * smooth(np.abs(q.n[:, 0]), 0.5, 0.7) * (t < 0) * (r > 235))  # one seam down each side
        c = h.mixed(c, h.INK, 0.5 * h.line(r - 356, 0.4) * (t < 0))
        c = c * h.lit(q)[:, None]
        bare = (t > 1.89) | (r < 153) & (t < 0)
        flesh = h.mixed(h.SKIN, h.SKIN_LOW, np.where(t > 1.8, 0.45 * smooth(q.n[:, 1], 0.1, -0.5), 0.8))
        return np.where(bare[:, None], flesh, c)

    return paint


# ---------------------------------------------------------------- field


def steel(h, q, k, edge):
    """Brushed steel: two tones by where it looks, fine strokes along it, a gold rim `edge` px from its outline."""
    up = 0.62 * q.n[:, 1] - 0.5 * q.n[:, 2] - 0.2 * q.n[:, 0]
    c = h.mixed(STEEL_LOW, STEEL, smooth(up, -0.3, -0.2))
    c = h.mixed(c, STEEL_LIT, 0.85 * smooth(up, 0.42, 0.5))
    c = c * (1 + 0.012 * np.sin(k * 2.1) + 0.01 * np.sin(k * 5.3 + 1))[:, None]
    return h.gold(c, edge - 1.5, 1.4)


def field(w):
    h, r, o, z, t = w.h, w.r, w.o, w.z, w.t
    # Bracers: steel over leather, closed by two straps on the inside of the arm.
    for s, sg in (("L", 1), ("R", -1)):
        g = np.where((o * sg > 0) & (t > 0), np.minimum(t - 1.24, 1.84 - t) * 109, -12)

        def bracer(q):
            c = steel(h, q, q.arm * 60, q.g)
            inner = smooth(q.n[:, 0] * np.sign(h.off(q.p)), 0.42, 0.5)  # she has her left at -x
            c = h.mixed(c, LEATHER, inner)
            for y in (1.4, 1.66):
                c = h.mixed(c, LEATHER_LOW, h.line((q.arm - y) * 109, 2.4) * inner)
            return h.gold(c, q.g - 1.5, 1.4)

        w.shell("bracer" + s, g, 2.6, (420, 420), bracer)
        # Greaves: the shin and the point below the knee; the calf stays free, so she can crouch.
        a = np.abs(o) - 42
        front = 616 + 16 * smooth(r, 700, 860) - z
        g = np.where((o * sg > 0) & (r > 600) & (w.arm < 0.1), np.minimum(np.minimum(front + 14, r - 676 - np.abs(a) * 0.9), 872 - r), -12)

        def greave(q):
            c = steel(h, q, h.row(q.p) * 0.6, q.g)
            return h.mixed(c, STEEL_LOW, 0.7 * h.line(np.abs(h.off(q.p)) - 42, 0.5) * (q.n[:, 2] < 0) * (q.g > 4))

        w.shell("greave" + s, g, 3.0, (420, 560), greave)
    # The strap from her right shoulder to her left hip: one plane through the body, so it closes behind.
    d = ((o + 47) * 150 - (r - 190) * 98) / math.hypot(150, 98)
    g = np.where((r > 182) & (r < 352) & (w.arm < 0.25), 5.2 - np.abs(d), -12)

    def strap(q):
        c = h.mixed(LEATHER * 1.1, LEATHER_LOW, smooth(np.sin(h.row(q.p) * 0.09), 0.5, 0.7) * 0.4)
        c = h.mixed(c, RGB(0xB08A62)[0], h.line(q.g - 1.6, 0.35) * (np.sin(h.row(q.p) * 2.2) > -0.2) * 0.8)  # stitches
        return h.mixed(c, h.INK, 1 - smooth(q.g, 0.3, 0.8))

    w.shell("strap", g, 2.4, (640, 640), strap)
    # Three lames on her left shoulder, each under the one above. One side only: the frame is a narrow column.
    j = h.rig.POSED
    p0, d = j["Bip_L_UpperArm"], j["Bip_L_LowerArm"] - j["Bip_L_UpperArm"]
    x = unit(np.cross(unit(d), P(0, 0, 1)))
    x = x if x[0] < 0 else -x
    y = P(0, 0, 1)

    def lame(q):
        e = np.minimum(q.uv[:, 1], 1 - q.uv[:, 1]) * 26
        return steel(h, q, q.uv[:, 0] * 90, np.minimum(e, np.minimum(q.uv[:, 0], 1 - q.uv[:, 0]) * 95))

    h.chart("lame", 420, 130, lame)
    for i, (t0, t1, r0, r1) in enumerate([(-0.20, 0.13, 13.5, 24.5), (0.07, 0.29, 21.5, 24.0), (0.23, 0.45, 20.0, 22.6)]):
        u, k = np.meshgrid(np.linspace(-1.9, 1.9, 25), np.linspace(0, 1, 7))
        rad = r0 + (r1 - r0) * np.sin(k * math.pi / 2) + 0.9 * k**4
        tip = 0.05 * np.cos(u * 0.8) * k  # each ends in a shallow point
        v = p0 + d * (t0 + (t1 - t0) * k + tip)[..., None] + (x * (np.cos(u) * rad)[..., None] + y * (np.sin(u) * rad * 1.08)[..., None]) * h.S
        p, f = v.reshape(-1, 3), quads(25, 7)
        f = outward(p, f, p0 + d * 0.15)
        ww = w.on("Bip_L_Shoulder", "Bip_L_UpperArm") if i == 0 else w.on("Bip_L_UpperArm")
        h.put(f"lame{i}", p, f, grid_uv(25, 7), "lame", ww(p))
        h.put(f"lame{i}in", p - normals(p, f) * 0.0015, f[:, ::-1], grid_uv(25, 7), "lame", ww(p), "liner")
    w.gem("stud", (47, 186, 603), (-0.35, 0.45, -0.85), 5.5, 5.5, w.hold(), jewel=False)


# ---------------------------------------------------------------- town

#        row   half width, front, back: narrow, or the column of her figure is lost
SKIRT = [[362, 63, 561, 656], [372, 68, 560, 660], [388, 77, 562, 666], [405, 84, 564, 672], [430, 90, 564, 681], [460, 93.5, 564, 685], [520, 96, 563.5, 687], [600, 99, 562.5, 690], [700, 104, 561, 695], [830, 111, 556, 702]]
FULL = 0.72  # as OpenSkirt.ts has it


def town(w):
    h = w.h
    # Silk sleeves: close above, full below the elbow, gathered into a cuff.
    pleat = lambda a, t: 1.5 * np.sin(a * 11 + 1.2 * np.sin(a * 3)) * smooth(t, 1.0, 1.6) + 0.5 * np.sin(a * 7) * smooth(t, 0.3, 0.6)

    def silk(q):
        a, t = q.uv[:, 0] * math.tau, q.t
        c = h.mixed(SILK, SILK_LOW, 0.75 * smooth(np.sin(a * 11 + 1.2 * np.sin(a * 3) - 1.0), 0.45, 0.6) * smooth(t, 0.9, 1.5))
        c = h.mixed(c, SILK_LOW, 0.8 * smooth(np.sin(a * 2 + t * 8), 0.8, 0.86) * smooth(t, 0.7, 0.85) * smooth(t, 1.25, 1.1))  # at the bend
        c = h.mixed(c, SILK_LOW * 0.92, 0.7 * smooth(-q.n[:, 1], 0.3, 0.4))
        c = np.where((t > 1.80)[:, None], h.mixed(h.PLUM, h.PLUM_LOW, 0.5 * smooth(-q.n[:, 1], 0, 0.2)), c)
        for at_, wd in ((0.225, 1.8), (1.81, 1.6), (1.90, 1.8)):
            c = h.gold(c, (t - at_) * 109, wd)
        return c

    h.chart("silk", 640, 760, silk)
    h.chart("silkin", 64, 64, lambda q: np.repeat(SILK_LOW[None] * 0.8, len(q.uv), 0))
    for s in "LR":
        w.tube("sleeve" + s, s, [(0.2, 1.4), (0.3, 2.6), (0.6, 4.0), (1.0, 5.2), (1.35, 8.5), (1.62, 10.5), (1.76, 6.5), (1.81, 2.2), (1.92, 2.0)], 44, "silk", pleat, back="silkin")

    # The skirt, wound as the beach one is: on the ring of bones that OpenSkirt.ts moves, open at her left.
    NU, NV, OPEN = 97, 22, math.radians(33)
    k_, u_ = np.meshgrid(np.linspace(0, 1, NU), np.linspace(0, 1, NV))
    k, u = k_.ravel(), u_.ravel()
    fuller = lambda a: (np.sign(np.sin(a)) * np.abs(np.sin(a)) ** FULL, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** FULL)
    turns = np.linspace(-math.tau, 2 * math.tau, 21601)
    fx, fz = fuller(turns)
    long_ = np.concatenate([[0], np.cumsum(np.hypot(np.diff(fx), 0.64 * np.diff(fz)))])
    HEM, N = 826.0, 10
    fold_ = lambda k: k * math.tau * N

    def skirt(k, u):
        rr = 363 + (HEM - 363 - 46 * np.exp(-k / 0.05) - 26 * np.exp(-(1 - k) / 0.05)) * u
        wd, zf, zb = curve(SKIRT, rr).T
        a0 = OPEN + 0.02 + 0.2 * u**1.3
        a1 = a0 + math.tau - 0.04 - 0.34 * u**1.3 + 0.16 * (1 - u) ** 2
        s0, s1 = np.interp(a0, turns, long_), np.interp(a1, turns, long_)
        a = np.interp(s0 + (s1 - s0) * k, long_, turns)
        off_ = 2.0 * k + (0.5 + 2.0 * smooth(u, 0.05, 0.9)) * np.sin(fold_(k)) * smooth(u, 0.04, 0.3)
        d = (zb - zf) / 2 + off_
        sx, cz = fuller(a)
        return (wd + off_) * sx, rr, (zf + zb) / 2 - d * cz

    v = h.XYZ(*skirt(k, u))
    f = quads(NU, NV)
    f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1), np.full(len(f), h.Z(618))], 1))
    n = normals(v, f)
    cols, down = np.linspace(0, 1, 14), (0.58, 0.72, 0.85, 0.98)
    fans = [h.rig.chain(f"Fan{i}_", [h.XYZ(*skirt(np.array(q), np.array(0.3)))], "Bip_C_Hips")[0] for i, q in enumerate(cols)]
    names = [h.rig.chain(f"Coat_S{i}_", [h.XYZ(*skirt(np.array(q), np.array(y))) for y in down], fans[i]) for i, q in enumerate(cols)]
    ww, d, c_ = Weights(h.rig, len(v)), np.interp(u, [0.52, 0.66, 0.79, 0.93], np.arange(4)), np.interp(k, cols, np.arange(14))
    for i in range(14):
        h.rig.column(names[i], fans[i], d, ww, np.clip(1 - np.abs(c_ - i), 0, 1))
    a_ = smooth(u, 0.02, 0.15)[:, None]
    ww.w = near(h.rig, v, w.v, w.w, 24, w.arm < 0.05).w * (1 - a_) + a_ * ww.w
    ww = ww.done()

    def cloth(q):
        k, u = q.uv.T
        x, y, wave = k * 620, u * (HEM - 363), np.sin(2 * fold_(k) - 0.8)
        c = h.mixed(h.PLUM, h.VIOLET * 1.12, smooth(u, 0.15, 1.0) * 0.8)
        c = h.mixed(c, c * 0.77, smooth(wave, 0.38, 0.46) * smooth(u, 0.02, 0.1))
        c = h.mixed(c, np.clip(c * 1.16 + 6, 0, 255), 0.6 * smooth(-wave, 0.72, 0.8) * smooth(u, 0.05, 0.2))
        end = y - (HEM - 363)
        for at_, wd in ((-34, 1.1), (-6, 4.6)):
            c = h.gold(c, end - at_, wd)
        # Between the two bands a row of small suns.
        cx = (x + 11) % 22 - 11
        ray = np.hypot(cx, end + 21)
        sun = np.maximum(1 - smooth(ray, 2.6, 3.1), (1 - smooth(ray, 6.6, 7.2)) * smooth(np.cos(np.arctan2(end + 21, cx) * 8), 0.55, 0.75) * smooth(ray, 3.8, 4.2))
        c = h.mixed(c, h.GOLD, sun)
        return h.gold(c, np.minimum(k, 1 - k) * 620 - 2.4, 2.0)

    uv = np.stack([k, u], 1)
    h.chart("skirt", 1640, 1130, cloth)
    h.chart("skirtin", 160, 160, lambda q: h.mixed(h.PLUM_LOW * 1.05, h.PLUM_LOW * 0.8, smooth(np.sin(q.uv[:, 0] * 60), 0.2, 0.5)))
    h.put("skirt", v, f, uv, "skirt", ww, n=n, keep=True)
    h.put("skirtin", v - n * 0.0022, f[:, ::-1], uv, "skirtin", ww, "liner", n=-n, keep=True)
    # The jabot under the collar: three falls of silk from one brooch.
    hold = w.hold(k=12)

    def fall(q):
        x, y = q.uv.T
        c = h.mixed(SILK, SILK_LOW, 0.7 * smooth(np.sin(x * 13 + 0.6), 0.3, 0.5))
        return h.mixed(c, h.GOLD, smooth(y, 0.93, 0.945))

    h.chart("fall", 120, 220, fall)
    for i, line_ in enumerate(([(0, 180, 603), (-6, 194, 589), (-10, 212, 566), (-12, 226, 551)], [(0, 180, 603), (6, 194, 589), (10, 212, 566), (12, 226, 551)], [(0, 180, 601), (0, 196, 584), (0, 213, 562), (0, 231, 545)])):
        w.strip(f"fall{i}", line_, (2.5, 6, 8.5, 9), "fall", hold)
    w.gem("brooch", (0, 180, 599), (0, 0.45, -0.9), 6.5, 6.5, hold)


# ---------------------------------------------------------------- ritual


def ritual(w):
    h, r, o, z, t = w.h, w.r, w.o, w.z, w.t
    S = h.S
    # The mantle: close over both shoulders, a point before and behind, no wider than the cloth is thick.
    arm = np.maximum(t, 0)
    edge = 236 + 30 * np.clip(1 - np.abs(o) / 34, 0, 1)
    g = np.minimum(np.minimum((edge - r) * 0.8, (0.30 - arm) * 70), r - 164)
    g = np.where((w.arm > 0.9) & (t > 0.6), -12, g)

    def mantle(q):
        a, y = np.abs(h.off(q.p)), h.row(q.p)
        c = h.mixed(h.VIOLET * 1.25, h.VIOLET * 0.9, smooth(np.sin(a * 0.16 + y * 0.03), 0.4, 0.55) * 0.8)
        # Rays from the throat, as the old sun is drawn.
        an = np.arctan2(a, y - 150)
        c = h.mixed(c, h.GOLD, h.line(np.sin(an * 14) * np.hypot(a, y - 150) / 14, 0.55, 0.3) * smooth(q.g, 7.5, 9) * smooth(y, 186, 196) * 0.9)
        c = h.gold(c, q.g - 7, 0.7)
        return h.gold(c, q.g - 2.2, 2.2)

    w.shell("mantle", g, 3.0, (860, 860), mantle)
    hold = w.hold(k=12)
    w.gem("clasp", (0, 186, 594), (0, 0.4, -0.92), 8, 10, hold)

    # Wide sleeves that hang behind the wrist, each on a chain of its own.
    HANG = 1.95  # the turn the cloth falls to: behind her and a little inward
    lobe = lambda a: np.clip(np.cos(a - HANG), 0, 1) ** 2
    grow = lambda a, t: 44 * smooth(t, 1.05, 1.95) ** 1.5 * lobe(a) + 1.2 * np.sin(a * 9) * smooth(t, 1.1, 1.7)

    def wide(q):
        a, t = q.uv[:, 0] * math.tau, q.t
        c = h.mixed(h.PLUM, h.VIOLET * 1.1, smooth(t, 0.7, 1.9) * 0.75)
        c = h.mixed(c, c * 0.7, smooth(np.sin(a * 9 - 0.9), 0.45, 0.56) * smooth(t, 1.0, 1.4))
        c = h.mixed(c, c * 0.72, 0.8 * smooth(np.sin(a * 2 + t * 8), 0.8, 0.86) * smooth(t, 0.7, 0.85) * smooth(t, 1.25, 1.1))
        for at_, wd in ((0.335, 1.6), (1.80, 0.9), (1.90, 4.6)):
            c = h.gold(c, (t - at_) * 109, wd)
        return c

    h.chart("wide", 800, 640, wide)
    h.chart("widein", 200, 200, lambda q: h.mixed(h.LINING, h.LINING * 0.72, smooth(np.sin(q.uv[:, 0] * 50), 0.2, 0.4)))
    for s in "LR":
        c, _d, x, y, rx, ry = w.limb(s, [1.72])
        out = lambda q: c[0] + x[0] * math.cos(HANG) * (rx[0] + q * S) + y[0] * math.sin(HANG) * (ry[0] + q * S)
        chain = h.rig.chain(f"Sleeve_{s}_", [out(q) for q in (6, 20, 34)], f"Bip_{s}_LowerArm")
        # It goes with the arm from the T pose to the drawing's stance.
        g, up = h.rig, f"Bip_{s}_LowerArm"
        for n in chain:
            g.BEND[n] = g.BEND[up]
            g.TPOSE[n] = g.TPOSE[up] + g.BEND[up].T @ (g.POSED[n] - g.POSED[up])

        def drape(ww, tt, a, chain=chain, s=s):
            free = (smooth(tt, 1.2, 1.7) * smooth(lobe(a), 0.1, 0.5))
            ww.w *= (1 - free)[:, None]
            h.rig.column(chain, f"Bip_{s}_LowerArm", lobe(a) * 2.4 * smooth(tt, 1.1, 1.8), ww, free)

        w.tube("wide" + s, s, [(0.32, 1.6), (0.5, 2.8), (0.8, 3.8), (1.1, 5.5), (1.4, 9), (1.7, 13), (1.94, 16)], 52, "wide", grow, back="widein", drape=drape)

    # Tabards, before and behind: between the panels, never over them.
    TOP, END = 364.0, 930.0
    down = [372, 470, 570, 670, 770, 870]

    def tabard(q):
        x, y = (q.uv[:, 0] - 0.5) * 2 * q.w, q.r
        c = h.mixed(SILK, SILK_LOW, 0.6 * smooth(np.sin(q.uv[:, 0] * 17 + 0.8), 0.5, 0.62))
        # A sun low on the cloth, its rays, and a line of small ones that climbs to the belt.
        d, an = np.hypot(x, y - 800), np.arctan2(y - 800, x)
        rays = (1 - smooth(d, 17 + 5 * (np.cos(an * 8) > 0), 18 + 5 * (np.cos(an * 8) > 0))) * smooth(np.cos(an * 16), 0.1, 0.35) * smooth(d, 11, 11.6)
        sun = np.maximum(np.maximum(rays, h.line(d - 9, 1.1)), 1 - smooth(d, 4.4, 5))
        yy = (y - 430) % 44 - 22
        dot = (1 - smooth(np.abs(x) * 1.6 + np.abs(yy), 5, 5.8)) * (y > 430) * (y < 760)
        c = h.mixed(c, h.GOLD_LOW, np.maximum(sun, dot))
        c = h.gold(c, y - (END - 34), 1.0)
        c = h.gold(c, y - (END - 9), 7.0)
        return h.gold(c, q.w - np.abs(x) - 3.0, 2.4)

    h.chart("tabard", 300, 1500, tabard)
    h.chart("tabardin", 100, 200, lambda q: np.repeat(h.LINING[None] * 0.72, len(q.uv), 0))
    u, y = np.meshgrid(np.linspace(-1, 1, 9), np.concatenate([np.linspace(TOP, 480, 10), np.linspace(500, END, 18)]))
    for name, way, prof in (
        ("fore", -1, [[364, 558], [390, 562], [430, 565], [480, 566], [560, 567], [700, 563], [930, 552]]),
        ("aft", 1, [[364, 661], [390, 668], [420, 679], [450, 684], [500, 684], [600, 688], [750, 696], [930, 708]])):
        half = np.interp(y, [TOP, 500, END], [19, 23, 30])
        depth = curve(prof, y.ravel())[:, 0].reshape(y.shape)
        depth = depth - way * (3.0 * u**2 * smooth(y, 380, 430) + 1.1 * np.sin(u * 8) * smooth(y, 480, 700))
        v = h.XYZ(u * half, y + 5 * (1 - np.abs(u)) * smooth(y, 800, END), depth).reshape(-1, 3)
        f = quads(9, len(y))
        n0 = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])
        f = f if n0[2] * way > 0 else f[:, ::-1]
        n, uv = normals(v, f), grid_uv(9, len(y))
        chains = []
        for i, q in enumerate((-0.8, 0.0, 0.8)):
            pts = [h.XYZ(q * np.interp(e, [TOP, 500, END], [19, 23, 30]), e, float(np.interp(e, *np.array(prof).T))) for e in down]
            chains.append(h.rig.chain(f"Coat_{name}{i}_", pts, "Bip_C_Hips"))
        ww = Weights(h.rig, len(v))
        for i in range(3):
            h.rig.column(chains[i], "Bip_C_Hips", np.interp(y.ravel(), [372, 420, 520, 620, 720, 820], np.arange(6)), ww, np.clip(1 - np.abs(np.interp(u.ravel(), [-0.8, 0, 0.8], np.arange(3)) - i), 0, 1))
        ww = ww.done()
        more = dict(r=y.ravel(), w=half.ravel())
        h.put(name, v, f, uv, "tabard", ww, n=n, extra=more, keep=True)
        h.put(name + "in", v - n * 0.0022, f[:, ::-1], uv, "tabardin", ww, "liner", n=-n, keep=True)

    # The halo behind her head: two rings and eight rays, all one piece of gold.
    c = np.array([0.0, 66.0, 704.0])
    h.chart("halo", 256, 48, lambda q: h.mixed(h.mixed(h.GOLD, h.GOLD_LIT, smooth(np.sin(q.uv[:, 0] * 19), 0.5, 0.8) * 0.8), h.GOLD_LOW, smooth(q.uv[:, 1], 0.55, 0.9) * 0.6))
    head = w.on("Bip_C_Head")
    for name, rad, thick in (("halo0", 74, 1.7), ("halo1", 62, 0.9)):
        a, b = np.meshgrid(np.linspace(0, math.tau, 49), np.linspace(0, math.tau, 6))
        k = rad + thick * np.cos(b)
        v = h.XYZ(c[0] + k * np.sin(a), c[1] - k * np.cos(a), c[2] + thick * np.sin(b))
        p, f = v.reshape(-1, 3), quads(49, 6)
        mid = h.XYZ(c[0] + rad * np.sin(a), c[1] - rad * np.cos(a), np.full(a.shape, c[2])).reshape(-1, 3)
        h.put(name, p, outward(p, f, mid[f].mean(1)), grid_uv(49, 6), "halo", head(p), "gold")
    for i in range(12):
        an, long = i / 12 * math.tau, 20 if i % 3 == 0 else 10
        s_, c_ = math.sin(an), math.cos(an)
        at_ = lambda rad, side, dz: h.XYZ(rad * s_ + side * c_, c[1] - rad * c_ + side * s_, c[2] + dz)
        ring = [at_(75, -2.6, 0), at_(75, 0, -1.6), at_(75, 2.6, 0), at_(75, 0, 1.6)]
        tip = at_(75 + long, 0, 0)
        p = np.array([q for j in range(4) for q in (ring[j], ring[(j + 1) % 4], tip)])
        f = np.arange(12).reshape(-1, 3)
        h.put(f"ray{i}", p, outward(p, f, at_(76, 0, 0)), np.tile([[0.1, 0.2], [0.2, 0.2], [0.15, 0.4]], (4, 1)), "halo", head(p), "gold")
