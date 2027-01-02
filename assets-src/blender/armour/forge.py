"""How a suit of armour is made (#295): every plate is a surface P(u, v) with a fine relief H over it, both as formulas.

The fine model is P + H evaluated once per texel of the plate's own chart; the lean model is P at a handful of knots. Because both
are one formula there is no ray to miss: the normal map is solved exactly for the lean triangles, in the very frame three.js
builds from the UVs (`getTangentFrame`). Only occlusion needs rays: Blender bakes it on a model of a knot every few texels.
Then steel, leather, mail, cloth and brass are painted by formula from relief, curvature and occlusion.

Metres, z up, facing -y; the wearer's left is +x. `mirror` pieces are made once, on the left, and share their chart with the right.
"""
import json
import math
import struct

import numpy as np

PX = 0.00233  # metres to a pixel of the reference sheet, its figure as tall as our base body
X = lambda d: np.asarray(d, float) * PX  # from the middle of the front view
Y = lambda s: (np.asarray(s, float) - 1096) * PX  # the side view
Z = lambda y: (830 - np.asarray(y, float)) * PX


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(x, y):
    """A smooth line through points that never overshoots them (Fritsch and Carlson); y may have columns."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    flat = y.ndim == 1
    if flat:
        y = y[:, None]
    h = np.diff(x)[:, None]
    d = np.diff(y, axis=0) / h
    m = np.zeros_like(y)
    if len(x) > 2:
        a, b = d[:-1], d[1:]
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        with np.errstate(divide="ignore", invalid="ignore"):
            m[1:-1] = np.where(a * b > 0, (w1 + w2) / (w1 / a + w2 / b), 0)
    m[0], m[-1] = d[0], d[-1]

    def f(q):
        q = np.clip(np.asarray(q, float), x[0], x[-1])
        i = np.clip(np.searchsorted(x, q, side="right") - 1, 0, len(x) - 2)
        hh = (x[i + 1] - x[i])[..., None]
        t = ((q - x[i])[..., None]) / hh
        t2, t3 = t * t, t * t * t
        out = (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * hh * m[i] + (3 * t2 - 2 * t3) * y[i + 1] + (t3 - t2) * hh * m[i + 1]
        return out[..., 0] if flat else out

    return f


def calmed(f, t, r):
    q = np.linspace(t[0], t[-1], max(8, int(t[-1] - t[0]) + 1))
    w = np.linspace(-1, 1, 13)
    k = np.exp(-3 * w * w)
    # Less toward the ends, so that they stay where they were.
    near = np.minimum(r * 2, np.minimum(q - q[0], q[-1] - q))[:, None]
    p = f(q[:, None] + near * w)
    return curve(q, (p * k[None, :, None]).sum(1) / k.sum())


def fn(k):
    return k if callable(k) else (lambda *_: k)


# ---------------------------------------------------------------- noise


def noise(x, y, seed=0):
    """Value noise, 0 to 1."""
    i, j = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = x - i, y - j
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)

    def at(a, b):
        n = (a * 374761393 + b * 668265263 + seed * 1274126177) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0

    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy


def fbm(x, y, seed=0, octaves=4):
    s, k, t = 0, 0.5, 0
    for o in range(octaves):
        s = s + k * noise(x * 2**o + 17.3 * o, y * 2**o - 9.1 * o, seed + o)
        t += k
        k *= 0.5
    return s / t


def blur(a, r):
    """Three box blurs, about a Gaussian of radius r texels."""
    r = int(r)
    if r < 1:
        return a
    for ax in (0, 1):
        for _ in range(3):
            n = a.shape[ax]
            p = np.concatenate([np.repeat(np.take(a, [0], ax), r + 1, ax), a, np.repeat(np.take(a, [n - 1], ax), r, ax)], ax)
            c = np.cumsum(p, ax, dtype=np.float64)
            a = ((np.take(c, range(2 * r + 1, n + 2 * r + 1), ax) - np.take(c, range(0, n), ax)) / (2 * r + 1)).astype(np.float32)
    return a


# ---------------------------------------------------------------- what plates lie on


class Tube:
    """A limb or the trunk by what the sheet shows of it. Rows: (t, d, half width, front, back[, wedge]) in the sheet's pixels: height in
    the picture, distance from the middle, and where front and back stand in the side view. `wedge` pulls the cheeks in, so that the front
    runs to a keel. Angle a: 0 front, 90 out to the left, 180 behind."""

    def __init__(self, rows, mid=None, back_wedge=0.0, box=1.0, calm=5.0):
        r = [(*q, 0.0) if len(q) == 5 else q for q in rows]
        self.t = [q[0] for q in r]
        cy = [(q[3] + q[4]) / 2 if mid is None else float(fn(mid)(q[0])) for q in r]
        self.c = curve(self.t, np.stack([X([q[1] for q in r]), Y(cy), Z(self.t)], 1))
        self.r = curve(self.t, np.array([[X(q[2]), X(c - q[3]), X(q[4] - c), q[5]] for q, c in zip(r, cy)]))
        if calm:
            # Polished plate shows every change of bend: the tables' lines are run smooth over some pixels.
            self.c, self.r = calmed(self.c, self.t, calm), calmed(self.r, self.t, calm)
        self.bw = back_wedge
        self.box = box  # under 1 squarer than an ellipse

    def frame(self, t):
        e = 11.0  # a wide chord: where the line bends fast, its sections must not cross
        ax = unit(self.c(np.minimum(t + e, self.t[-1])) - self.c(np.maximum(t - e, self.t[0])))
        o = np.array([1.0, 0, 0]) - ax * ax[..., :1]
        o = unit(o)
        f = unit(np.cross(ax, o))
        f = np.where(f[..., 1:2] > 0, -f, f)
        return o, f

    def at(self, a, t, out=0.0):
        """a in degrees."""
        a, t = np.broadcast_arrays(np.radians(np.asarray(a, float)), np.asarray(t, float))
        c, r = self.c(t), self.r(t)
        o, f = self.frame(t)
        s, k = np.sin(a), np.cos(a)
        if self.box != 1:
            s, k = np.sign(s) * np.abs(s) ** self.box, np.sign(k) * np.abs(k) ** self.box
        front = k > 0
        deep = np.where(front, r[..., 1], r[..., 2])
        w = np.where(front, r[..., 3], self.bw)
        fold = np.abs(np.sin(2 * a)) * w * deep
        y = np.where(front, k * deep - fold, k * deep + fold)
        d = o * (s * r[..., 0])[..., None] + f * y[..., None]
        # Out along the ellipse's own normal, not away from its middle.
        n = unit(o * (s * deep)[..., None] + f * (k * r[..., 0])[..., None])
        return c + d + n * np.broadcast_to(out, a.shape)[..., None]

    def band(self, a0, a1, t0, t1, out=0.0):
        """A plate on it between two angles and two heights; each may be a function: the sides of v, the edges of the angle; out of (u, v, a)."""
        a0, a1, t0, t1, out = map(fn, (a0, a1, t0, t1, out))

        def P(u, v):
            lo, hi = a0(v), a1(v)
            a = lo + (hi - lo) * u
            top, low = t0(a), t1(a)
            return self.at(a, top + (low - top) * v, out(u, v, a))

        return P


class Arches:
    """Hoops from front to back over a shoulder. Rows: (v, (d, y) at the middle, (d, y) at the ends, front, back in the side view, bow, sag)."""

    def __init__(self, rows, reach=82):
        self.f = curve([r[0] for r in rows], np.array([[*X([r[1][0]]), *Z([r[1][1]]), *X([r[2][0]]), *Z([r[2][1]]), *Y([r[3]]), *Y([r[4]]), r[5], r[6]] for r in rows]))
        self.reach = math.radians(reach)

    def __call__(self, u, v):
        q = self.f(v)
        p = (2 * u - 1) * self.reach
        c, s = np.maximum(np.cos(p), 1e-4), np.sin(p) / math.sin(self.reach)
        k = math.cos(self.reach)
        x = ((c - k) / (1 - k)).clip(1e-5) ** q[..., 6]
        z = ((c - k) / (1 - k)).clip(1e-5) ** q[..., 7]
        mid, half = (q[..., 4] + q[..., 5]) / 2, (q[..., 5] - q[..., 4]) / 2
        return np.stack([q[..., 2] + (q[..., 0] - q[..., 2]) * x, mid + half * s, q[..., 3] + (q[..., 1] - q[..., 3]) * z], -1)


# ---------------------------------------------------------------- pieces


class Chart:
    """One piece in the picture: everything known at each of its texels."""


class Piece:
    def __init__(self, name, bone, P, u, v, mat="steel", relief=None, rim=(), lip=True, dense=1.0, mirror=True, share=None, to=None, rivets=(), paint=None, bead=(0.0068, 0.0027), twin=False, out=None, open_=0.3):
        self.name, self.bone, self.P, self.mat, self.relief, self.rim = name, bone, P, mat, relief, rim
        self.u, self.v = (np.linspace(0, 1, k + 1) if isinstance(k, int) else np.asarray(k, float) for k in (u, v))
        self.lip, self.dense, self.mirror, self.share, self.to, self.rivets, self.paint, self.bead = lip, dense, mirror, share, to, rivets, paint, bead
        self.twin = twin  # Half of one plate: its seam in the middle has no edge.
        self.out = out
        self.part = "armour"  # the mesh it goes into
        self.gilt = False  # its rims, rivets and edge are gold
        self.open = open_  # as dark as occlusion may make it: limbs that hang here don't always
        self.size()

    def size(self):
        g = np.linspace(0, 1, 33)
        U, V = np.meshgrid(g, g)
        p = self.P(U, V)
        self.lu = np.linalg.norm(np.diff(p, axis=1), axis=2).sum(1)
        self.lv = np.linalg.norm(np.diff(p, axis=0), axis=2).sum(0)
        self.w, self.h = float(np.percentile(self.lu, 80)), float(np.percentile(self.lv, 80))
        # Which way is out.
        n = np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0))
        ref = p - p.reshape(-1, 3).mean(0) if self.out is None else np.broadcast_to(np.asarray(self.out, float), p.shape)
        self.turn = 1.0 if (n * ref).sum() > 0 else -1.0
        # Rims get a knot of their own where they end.
        b = self.bead[0]
        for side in self.rim:
            ax, end = side[0], side[1]
            k = self.u if ax == "u" else self.v
            e = b * 1.05 / (self.w if ax == "u" else self.h)
            e = e if end == "0" else 1 - e
            k = np.unique(np.append(k[(np.abs(k - e) > abs(0.35 * (k[1] - k[0]))) | (k == 0) | (k == 1)], e))
            if ax == "u":
                self.u = k
            else:
                self.v = k

    # -------------------------------------------------------- the fine model, a texel at a time

    def chart(self, w, h):
        c = Chart()
        u, v = (np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h
        U, V = np.meshgrid(u, v)
        c.u, c.v, c.w, c.h = U, V, w, h
        c.P = self.P(U, V)
        pu, pv = np.gradient(c.P, axis=1), np.gradient(c.P, axis=0)
        n = np.cross(pu, pv) * self.turn
        bad = np.linalg.norm(n, axis=2) < 1e-13
        c.n = unit(n)
        if bad.any():
            c.n[bad] = np.array([0, 0, 1.0])
        lu, lv = np.linalg.norm(pu, axis=2), np.linalg.norm(pv, axis=2)
        c.su, c.sv = np.cumsum(lu, 1) - lu / 2, np.cumsum(lv, 0) - lv / 2
        # Across a slanting edge, not along the row that meets it.
        lean = np.clip(np.linalg.norm(np.cross(pu, pv), axis=2) / np.maximum(lu * lv, 1e-14), 0.2, 1)
        Lu, Lv = c.su[:, -1:] + lu[:, -1:] / 2, c.sv[-1:] + lv[-1:] / 2
        c.edge = {"u0": c.su * lean[:, :1], "u1": (Lu - c.su) * lean[:, -1:], "v0": c.sv * lean[:1], "v1": (Lv - c.sv) * lean[-1:]}
        c.a = None
        c.texel = float(np.median(lu))
        c.H = np.zeros((h, w))
        c.mark = {}  # masks the paint asks for
        rim = np.full((h, w), 9.0)
        for s in self.rim:
            rim = np.minimum(rim, c.edge[s])
        c.rim = rim
        every = np.minimum.reduce(list(c.edge.values()))
        c.any = every
        b, t = self.bead
        if self.rim:
            x = (rim - b * 0.5) / (b * 0.5)
            c.H += t * np.sqrt(np.clip(1 - x * x, 0, 1)) * (rim < b) + t * 0.9 * (rim < b * 0.5) * (1 - np.sqrt(np.clip(1 - x * x, 0, 1))) * 0.35
            c.H -= 0.0007 * np.exp(-(((rim - b * 1.25) / 0.0016) ** 2))
        c.mark["rim"] = step(b * 1.1, b * 0.8, rim) if self.rim else np.zeros((h, w))
        if self.relief:
            self.relief(c)
        for q in self.rivets:
            rivet(c, *q)
        return c

    def solve(self, c):
        """Normals of the fine model, then as the map the lean triangles need."""
        ph = c.P + c.n * c.H[..., None]
        gu, gv = np.gradient(ph, axis=1), np.gradient(ph, axis=0)
        n = np.cross(gu, gv) * self.turn
        c.fine = np.where(np.linalg.norm(n, axis=2, keepdims=True) > 1e-13, unit(n), c.n)
        du, dv = np.gradient(c.fine, axis=1), np.gradient(c.fine, axis=0)
        c.bend = (du * gu).sum(2) / np.maximum((gu * gu).sum(2), 1e-9) + (dv * gv).sum(2) / np.maximum((gv * gv).sum(2), 1e-9)
        c.ph = ph
        p, nn = self.knots()
        i = np.clip(np.searchsorted(self.u, c.u[0], side="right") - 1, 0, len(self.u) - 2)
        j = np.clip(np.searchsorted(self.v, c.v[:, 0], side="right") - 1, 0, len(self.v) - 2)
        fu = ((c.u[0] - self.u[i]) / (self.u[i + 1] - self.u[i]))[None].repeat(c.h, 0)
        fv = ((c.v[:, 0] - self.v[j]) / (self.v[j + 1] - self.v[j]))[:, None].repeat(c.w, 1)
        I, J = np.meshgrid(i, j)
        a = (fu >= fv)[..., None]
        p00, p10, p11, p01 = p[J, I], p[J, I + 1], p[J + 1, I + 1], p[J + 1, I]
        n00, n10, n11, n01 = nn[J, I], nn[J, I + 1], nn[J + 1, I + 1], nn[J + 1, I]
        fu, fv = fu[..., None], fv[..., None]
        N = unit(np.where(a, n00 * (1 - fu) + n10 * (fu - fv) + n11 * fv, n00 * (1 - fv) + n11 * fu + n01 * (fv - fu)))
        du_, dv_ = (self.u[I + 1] - self.u[I])[..., None] * c.w, (self.v[J + 1] - self.v[J])[..., None] * c.h
        e1, e2 = np.where(a, p10 - p00, p11 - p00), np.where(a, p11 - p00, p01 - p00)
        s1, t1, s2, t2 = du_, np.where(a, 0, dv_), np.where(a, du_, 0), dv_
        if self.turn < 0:
            e1, e2, s1, t1, s2, t2 = e2, e1, s2, t2, s1, t1
        q1, q0 = np.cross(e2, N), np.cross(N, e1)
        T, B = q1 * s1 + q0 * s2, q1 * t1 + q0 * t2
        k = 1 / np.sqrt(np.maximum(np.maximum((T * T).sum(2), (B * B).sum(2)), 1e-30))[..., None]
        T, B = T * k, B * k
        tt, bb, tb = (T * T).sum(2), (B * B).sum(2), (T * B).sum(2)
        x, y = (T * c.fine).sum(2), (B * c.fine).sum(2)
        det = np.maximum(tt * bb - tb * tb, 1e-6)
        m = np.stack([(x * bb - y * tb) / det, (y * tt - x * tb) / det, np.maximum((N * c.fine).sum(2), 0.08)], -1)
        c.map = unit(np.clip(m, -4, 4))

    # -------------------------------------------------------- the lean model

    def knots(self):
        U, V = np.meshgrid(self.u, self.v)
        p = self.P(U, V)
        e = 1e-3
        uu = self.P(np.minimum(U + e, 1), V) - self.P(np.maximum(U - e, 0), V)
        vv = self.P(U, np.minimum(V + e, 1)) - self.P(U, np.maximum(V - e, 0))
        n = np.cross(uu, vv) * self.turn
        weak = np.linalg.norm(n, axis=2) < 1e-13
        n = unit(n)
        if weak.any():
            # A tip or a pole: as the ring beside it.
            near = unit(np.cross(self.P(np.clip(U + e, 0, 1), np.clip(V, 0.02, 0.98)) - self.P(np.clip(U - e, 0, 1), np.clip(V, 0.02, 0.98)), self.P(np.clip(U, 0.02, 0.98), np.clip(V + e, 0, 1)) - self.P(np.clip(U, 0.02, 0.98), np.clip(V - e, 0, 1))) * self.turn)
            n[weak] = near[weak]
        if self.rim:
            lift = np.zeros(U.shape)
            for s in self.rim:
                on = (U if s[0] == "u" else V) == (0 if s[1] == "0" else 1)
                lift[on] = self.bead[1] * 0.8
            p = p + n * lift[..., None]
        return p, n

    def mesh(self, rect, edge, N):
        """Vertices, normals, UVs, triangles; `rect` and `edge` (x, y, w, h) in texels of the N × N picture."""
        p, n = self.knots()
        h, w = p.shape[:2]
        U, V = np.meshgrid(self.u, self.v)
        x, y, cw, ch = rect
        uv = np.stack([(x + U * cw) / N, (y + V * ch) / N], -1)
        k = np.arange(h * w).reshape(h, w)
        a, b, c, d = k[:-1, :-1], k[:-1, 1:], k[1:, 1:], k[1:, :-1]
        f = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
        v, nn, t = [p.reshape(-1, 3)], [n.reshape(-1, 3)], [uv.reshape(-1, 2)]
        f = [f if self.turn > 0 else f[:, ::-1]]
        if self.lip:
            thick = 0.0042 if self.lip is True else self.lip
            total = h * w
            ex, ey, ew, eh = edge
            for s, line, other in (("v0", k[0], k[1]), ("u1", k[:, -1], k[:, -2]), ("v1", k[-1][::-1], k[-2][::-1]), ("u0", k[:, 0][::-1], k[:, 1][::-1])):
                if self.twin and s == "u0":
                    continue
                q, qn = p.reshape(-1, 3)[line], n.reshape(-1, 3)[line]
                off = unit(q - p.reshape(-1, 3)[other])
                off = np.nan_to_num(off)
                m = len(line)
                far = np.linalg.norm(np.diff(q, axis=0), axis=1)
                if far.sum() < 1e-4:
                    continue
                along = np.concatenate([[0], np.cumsum(far)]) / max(far.sum(), 0.3)
                for o, side in ((0.0, 0.0), (thick, 1.0)):
                    v.append(q - qn * o)
                    nn.append(unit(off + qn * (1.1 - side)))
                    t.append(np.stack([(ex + 2 + along * (ew - 4)) / N, np.full(m, (ey + 2 + side * (eh - 4)) / N)], -1))
                i = np.arange(m - 1)
                g = np.concatenate([np.stack([i, i + m, i + 1], 1), np.stack([i + 1, i + m, i + m + 1], 1)]) + total
                # Wound so that it shows outward.
                tri = np.concatenate(v)[g[len(g) // 4]]
                face = np.cross(tri[1] - tri[0], tri[2] - tri[0])
                f.append(g if face @ unit(off[m // 2 if m > 2 else 0]) >= 0 else g[:, ::-1])
                total += 2 * m
        return np.concatenate(v), np.concatenate(nn), np.concatenate(t), np.concatenate(f)


# ---------------------------------------------------------------- relief


def rivet(c, u, v, r=0.0042, h=0.0022):
    """A dome of steel, and the groove it sits in."""
    j, i = int(np.clip(v * c.h, 0, c.h - 1)), int(np.clip(u * c.w, 0, c.w - 1))
    d = np.linalg.norm(c.P - c.P[j, i], axis=2)
    c.H += h * np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1)) - 0.0005 * np.exp(-(((d - r * 1.25) / 0.0009) ** 2))
    c.mark["rivet"] = np.maximum(c.mark.get("rivet", 0), step(r * 1.15, r * 0.9, d))


def far_from(x, y, pts):
    """Distance from a line of points."""
    d = np.full(x.shape, 1e9)
    for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
        ex, ey = bx - ax, by - ay
        t = np.clip(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - ex * t, y - ay - ey * t))
    return d


def smooth_line(pts, n=24):
    p = np.asarray(pts, float)
    t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    return curve(t, p)(np.linspace(0, t[-1], n))


def ridge(c, d, w=0.0034, h=0.0016):
    """A raised line: d metres from it."""
    c.H += h * np.exp(-((d / w) ** 2)) - 0.0004 * np.exp(-(((d - w * 2.1) / (w * 0.7)) ** 2))
    c.mark["line"] = np.maximum(c.mark.get("line", 0), np.exp(-((d / (w * 0.75)) ** 2)) * min(1, h / 0.0013))


def fold(c, d, w=0.006, h=0.0022):
    """A step: the plate lies higher on the side where d is above nought, with a lit edge."""
    c.H += h * step(-w * 0.5, w * 0.5, d) + 0.0007 * np.exp(-(((d - w * 0.6) / 0.0022) ** 2)) - 0.0005 * np.exp(-(((d + w * 0.65) / 0.0018) ** 2))
    c.mark["line"] = np.maximum(c.mark.get("line", 0), np.exp(-(((d - w * 0.45) / 0.0024) ** 2)))


def crease(c, d, w=0.0016, h=0.0008):
    c.H -= h * np.exp(-((d / w) ** 2))


# ---------------------------------------------------------------- paint


def mix(a, b, k):
    k = np.asarray(k)[..., None]
    return np.asarray(a, float) * (1 - k) + np.asarray(b, float) * k


def strokes(c, seed, per=26, lo=0.01, hi=0.05):
    """Scratches: thin lines, most of them along the brushing."""
    r = np.random.default_rng(seed)
    out = np.zeros((c.h, c.w))
    area = c.su.max() * c.sv.max()
    k = c.texel
    for _ in range(int(area * per / 0.05)):
        long = r.uniform(lo, hi) * r.uniform(0.4, 1)
        t = r.normal(1.57, 0.35) if r.random() < 0.75 else r.uniform(0, 3.14)
        x0, y0 = r.uniform(0, c.w), r.uniform(0, c.h)
        m = max(3, int(long / k))
        s = np.linspace(0, 1, m * 2)
        bow = r.normal(0, 0.02) * m
        x, y = x0 + np.cos(t) * s * m - np.sin(t) * bow * s * (1 - s) * 4, y0 + np.sin(t) * s * m + np.cos(t) * bow * s * (1 - s) * 4
        ok = (x >= 0) & (y >= 0) & (x < c.w) & (y < c.h)
        out[y[ok].astype(int), x[ok].astype(int)] = np.maximum(out[y[ok].astype(int), x[ok].astype(int)], (np.sin(s * np.pi)[ok] ** 0.5) * r.uniform(0.35, 1))
    return out


def steel(c, tone=(146, 144, 150), seed=1, rough=0.29, dark=0.0):
    """Brushed and worn: streaks along the form, edges rubbed bright, dirt where no cloth gets to."""
    su, sv = c.su + seed * 1.7, c.sv + seed * 0.9
    cloud = fbm(su * 11, sv * 8, seed, 3)
    sway = (fbm(su * 5, sv * 4, seed + 5, 2) - 0.5) * 0.012
    # Brushed in patches, each at its own slant, as a hand does it.
    patch = fbm(su * 15 + 3, sv * 11, seed + 31, 2)
    share = [step(0.5, 0.36, patch), 0, step(0.5, 0.64, patch)]
    share[1] = 1 - share[0] - share[2]
    brush = broad = 0
    for i, (k, t) in enumerate(zip(share, (-0.3, 0.05, 0.38))):
        x, y = (su + sway) * math.cos(t) + sv * math.sin(t), sv * math.cos(t) - su * math.sin(t)
        brush = brush + k * fbm(x * 340, y * 12, seed + 9 + i, 3)
        broad = broad + k * fbm(x * 90, y * 7, seed + 21 + i, 3)
    wear = np.clip(blur(np.clip(c.bend / 420, -0.6, 1.0).astype(np.float32), 1), 0, 1)
    wear = np.clip(wear * (0.75 + 0.6 * fbm(su * 60, sv * 60, seed + 3, 2)), 0, 1)
    line = c.mark.get("line", 0) * 0.5 + c.mark["rim"] * 0.28 + c.mark.get("rivet", 0) * 0.3
    sunk = step(0.0, 1.0, np.clip(-c.bend / 500, 0, 1))
    dirt = np.clip((1 - c.ao) ** 1.1 * 1.15 + 0.5 * sunk - 0.25 * wear, 0, 1) * (0.7 + 0.6 * fbm(su * 38, sv * 30, seed + 4, 3))
    scratch = strokes(c, seed)
    col = np.array(tone, float) * (0.86 + 0.22 * cloud + 0.07 * (broad - 0.5) + 0.11 * (brush - 0.5))[..., None]
    col = col * mix((1, 1, 1), (1.02, 0.99, 0.96), cloud)
    col = mix(col, (216, 214, 216), np.clip(0.75 * wear + line, 0, 0.9))
    col = mix(col, (190, 188, 192), 0.3 * scratch)
    col = mix(col, (46, 42, 46), np.clip(dirt, 0, 0.85))
    col = col * (1 - dark)
    c.rough = np.clip(rough + 0.22 * (cloud - 0.5) + 0.08 * (brush - 0.5) + 0.09 * (broad - 0.5) - 0.1 * wear + 0.3 * dirt, 0.16, 0.85)
    c.metal = np.clip(1 - 0.55 * dirt, 0, 1)
    c.col = col


GOLD = (178, 142, 100)


def gilt(c, k, seed=1):
    """Pale gold laid where `k` says: rubbed bright on its height, brown in its grooves."""
    cloud = fbm(c.su * 70 + seed, c.sv * 70, seed + 40, 3)
    wear = np.clip(c.bend / 620, 0, 1)
    col = np.array(GOLD, float) * (0.78 + 0.4 * cloud)[..., None]
    col = mix(col, (236, 208, 166), np.clip(0.75 * wear, 0, 0.85))
    col = mix(col, (64, 42, 28), np.clip((1 - c.ao) * 0.9 + 0.5 * np.clip(-c.bend / 500, 0, 1), 0, 0.85))
    c.col, c.rough, c.metal = mix(c.col, col, k), c.rough * (1 - k) + np.clip(0.3 + 0.2 * (cloud - 0.5), 0.15, 0.8) * k, c.metal * (1 - k) + k


def leather(c, seed=1, tone=(42, 31, 28)):
    su, sv = c.su + seed, c.sv + seed * 0.7
    grain = fbm(su * 420, sv * 420, seed, 2)
    cloud = fbm(su * 22, sv * 22, seed + 2, 3)
    worn = np.clip(blur(np.clip(c.bend / 300, -0.4, 1).astype(np.float32), 1), 0, 1) * (0.6 + 0.8 * cloud)
    dirt = (1 - c.ao) ** 1.1
    col = np.array(tone, float) * (0.72 + 0.42 * cloud + 0.3 * (grain - 0.5))[..., None]
    col = mix(col, (92, 70, 58), np.clip(0.55 * worn + 0.3 * c.mark["rim"], 0, 0.8))
    col = mix(col, (20, 14, 13), np.clip(dirt + 0.6 * c.mark.get("dark", 0), 0, 0.85))
    col = mix(col, (150, 126, 100), 0.3 * c.mark.get("stitch", 0))
    c.col, c.rough, c.metal = col, np.clip(0.56 + 0.2 * (cloud - 0.5) + 0.12 * grain, 0.3, 0.9), np.zeros(col.shape[:2])
    c.metal = c.metal + 0.9 * c.mark.get("rivet", 0)
    c.col = mix(c.col, (176, 150, 112), c.mark.get("rivet", 0))


def brass(c, seed=1):
    cloud = fbm(c.su * 60 + seed, c.sv * 60, seed, 3)
    wear = np.clip(c.bend / 700, 0, 1)
    col = np.array((128, 108, 86), float) * (0.74 + 0.5 * cloud)[..., None]
    col = mix(col, (208, 188, 156), np.clip(0.8 * wear, 0, 0.9))
    col = mix(col, (38, 26, 20), np.clip((1 - c.ao) * 1.0 + 0.4 * np.clip(-c.bend / 500, 0, 1), 0, 0.85))
    c.col, c.rough, c.metal = col, np.clip(0.34 + 0.2 * (cloud - 0.5), 0.15, 0.8), np.ones(col.shape[:2])


def mail(c, seed=1):
    """Rings four in one: painted from the relief `rings` laid down."""
    k = c.mark["ring"]
    cloud = fbm(c.su * 30, c.sv * 30, seed, 3)
    col = mix((24, 24, 27), (134, 132, 138), np.clip(k, 0, 1) ** 1.3 * (0.6 + 0.6 * cloud))
    col = mix(col, (8, 8, 10), np.clip((1 - c.ao) * 1.0, 0, 0.9))
    c.col, c.rough, c.metal = col, np.full(k.shape, 0.42), np.clip(k * 1.2, 0.25, 1)


def cloth(c, seed=1, tone=(70, 67, 80)):
    weave = fbm(c.su * 900, c.sv * 900, seed, 2)
    cloud = fbm(c.su * 25, c.sv * 25, seed + 1, 3)
    col = np.array(tone, float) * (0.8 + 0.3 * cloud + 0.2 * (weave - 0.5))[..., None]
    col = mix(col, (92, 90, 106), 0.5 * np.clip(c.bend / 90, 0, 1))
    col = mix(col, (14, 14, 24), np.clip(0.75 * c.mark.get("seam", 0) + (1 - c.ao) ** 1.2, 0, 0.9))
    c.col, c.rough, c.metal = col, np.full(col.shape[:2], 0.82), np.zeros(col.shape[:2])


def rings(c, pitch=0.0072, deep=0.0016):
    """Mail as relief: rows of leaning loops, every second row the other way."""
    x, y = c.su / pitch, c.sv / (pitch * 0.66)
    row = np.floor(y)
    fy = y - row - 0.5
    lean = np.where(row % 2 == 0, 1.0, -1.0)
    fx = (x + 0.5 * (row % 2) + lean * fy * 0.42) % 1 - 0.5
    d = np.hypot(fx * 1.05, fy * 0.86)
    loop = np.exp(-(((d - 0.3) / 0.13) ** 2))
    c.mark["ring"] = loop
    c.H += deep * loop


def quilt(c, a=0.052, b=0.07, deep=0.0055, flat=False):
    """Diamonds sewn through and puffed up between the seams; `flat`: laid out as one sees them from before, where the piece closes."""
    x, y = (np.abs(c.P[..., 0]), c.P[..., 2]) if flat else (c.su, c.sv)
    p, q = x / a + y / b, x / a - y / b
    fp, fq = np.abs(p - np.round(p)), np.abs(q - np.round(q))
    k = np.minimum(fp, fq)
    c.H += deep * (1 - np.exp(-k / 0.11)) + 0.0011 * (fbm(c.su * 55, c.sv * 40, 7, 3) - 0.5) * step(0.05, 0.2, k)
    c.mark["seam"] = np.exp(-((k / 0.05) ** 2))


PAINT = {"steel": steel, "leather": leather, "brass": brass, "mail": mail, "cloth": cloth}


# ---------------------------------------------------------------- the whole suit


def pack(sizes, N, gap=6):
    """Rows of charts, the tallest first; None when they don't fit."""
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1])
    at, shelves = {}, []
    y = gap // 2
    for i in order:
        w, h = sizes[i]
        for s in shelves:
            if h <= s[1] and s[2] + w + gap <= N:
                at[i] = (s[2], s[0])
                s[2] += w + gap
                break
        else:
            if y + h + gap > N or w + gap > N:
                return None
            shelves.append([y, h, gap // 2 + w + gap])
            at[i] = (gap // 2, y)
            y += h + gap
    return [at[i] for i in range(len(sizes))]


def dilate(img, full, times):
    """Paint runs on past the edge of its chart, so that small pictures of it don't bleed."""
    for _ in range(times):
        if full.all():
            break
        s, k = np.zeros_like(img), np.zeros(full.shape, np.float32)
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            r = np.roll(full, d, ax)
            s += np.roll(img, d, ax) * r[..., None]
            k += r
        new = ~full & (k > 0)
        img[new] = s[new] / k[new][:, None]
        full = full | new
    return img


class Suit:
    def __init__(self, name):
        self.name, self.pieces = name, []

    def add(self, *a, **k):
        p = Piece(*a, **k)
        self.pieces.append(p)
        return p

    def lay(self, N):
        own = [p for p in self.pieces if p.share is None]
        self.gold = any(p.gilt for p in own)
        strip = (0.3, 0.006)

        def sizes(k):
            out = []
            for p in own:
                w, h = max(6, round(p.w * k * p.dense)), max(6, round(p.h * k * p.dense))
                p.flip = h > w
                out.append((h, w) if p.flip else (w, h))
            return [*out, (round(strip[0] * k), max(8, round(strip[1] * k)) * (2 if self.gold else 1))]

        lo, hi = 100, 4000
        for _ in range(24):
            k = (lo + hi) / 2
            if pack(sizes(k), N):
                lo = k
            else:
                hi = k
        s = sizes(lo)
        for p, (w, h), (x, y) in zip([*own, None], s, pack(s, N)):
            if p is None:
                h = h // 2 if self.gold else h
                self.edge, self.edge_gold = (x, y, w, h), (x, y + h, w, h)
            else:
                p.rect = (x, y, w, h)
        by = {p.name: p for p in own}
        for p in self.pieces:
            if p.share:
                p.rect, p.flip = by[p.share].rect, by[p.share].flip
        self.per_metre = lo
        return own

    def forge(self, N, occlude, progress=print):
        """The pictures: colour, normal, and occlusion / roughness / metal in one."""
        own = self.lay(N)
        used = sum(p.rect[2] * p.rect[3] for p in own) / N / N
        progress(f"{self.per_metre:.0f} texels to a metre, {used:.0%} of the picture used")
        for p in own:
            x, y, w, h = p.rect
            p.c = p.chart(*((h, w) if p.flip else (w, h)))
            p.solve(p.c)
            for key in ("n", "fine"):
                delattr(p.c, key)
        ao = occlude(self, own, N)
        col, nor, orm = (np.zeros((N, N, 3), np.float32) for _ in range(3))
        full = np.zeros((N, N), bool)
        for seed, p in enumerate(own, 1):
            x, y, w, h = p.rect
            c = p.c
            a = ao[y : y + h, x : x + w]
            c.ao = np.clip(a.T if p.flip else a, p.open, 1)
            paint = p.paint or PAINT[p.mat]
            paint(c, seed=seed)
            if p.gilt:
                gilt(c, np.clip(np.maximum.reduce([c.mark['rim'], c.mark.get('rivet', c.mark['rim']), c.mark.get('gilt', c.mark['rim'])]), 0, 1), seed)
            # Flipped charts lie on their side: rows are columns (and the map's two axes change places).
            m = c.map[..., [1, 0, 2]].transpose(1, 0, 2) if p.flip else c.map
            o = np.stack([c.ao, c.rough, c.metal], -1)
            s = np.s_[y : y + h, x : x + w]
            col[s] = c.col.transpose(1, 0, 2) if p.flip else c.col
            nor[s] = m
            orm[s] = o.transpose(1, 0, 2) if p.flip else o
            full[s] = True
            p.c = None
        for (x, y, w, h), tone in ((self.edge, (172, 170, 174)), (self.edge_gold, GOLD))[: 2 if self.gold else 1]:
            r = fbm(np.linspace(0, 60, w)[None].repeat(h, 0), np.linspace(0, 2, h)[:, None].repeat(w, 1), 3, 3)
            fall = np.linspace(1, 0.55, h)[:, None]
            s = np.s_[y : y + h, x : x + w]
            col[s] = (np.array(tone) * (0.8 + 0.3 * r)[..., None]) * fall[..., None]
            nor[s] = (0, 0, 1)
            orm[s] = np.stack([fall.repeat(w, 1) ** 0.6, 0.36 + 0.2 * r, np.ones_like(r)], -1)
            full[s] = True
        return [dilate(i, full.copy(), 5) for i in (np.clip(col / 255, 0, 1), nor * 0.5 + 0.5, orm)]

    def parts(self, N):
        """(piece, mirrored?, vertices, normals, uvs, triangles)."""
        for p in self.pieces:
            edge = self.edge_gold if p.gilt else self.edge
            if p.flip:
                x, y, w, h = p.rect
                v, n, t, f = p.mesh((0, 0, 1, 1), edge, N)
                k = len(p.u) * len(p.v)
                q = t[:k] * N
                t[:k] = np.stack([x + q[:, 1] * w, y + q[:, 0] * h], 1) / N
            else:
                v, n, t, f = p.mesh(p.rect, edge, N)
            yield p, False, v, n, t, f
            if p.mirror:
                m = np.array([-1.0, 1, 1])
                yield p, True, v * m, n * m, t, f[:, ::-1]


def glb(path, v, n, t, f, bones=None, more=()):
    """One mesh without a material (the game has its own), y up, facing +z. `bones`: (indices, weights), without a skin: wear.ts has the joints.
    `more`: further meshes beside it that the game can hide, each (name, v, n, t, f, bones)."""
    blobs, views, acc, meshes = b"", [], [], []
    up = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype("<f4")
    for name, v, n, t, f, bones in (("armour", v, n, t, f, bones), *more):
        # Where a piece runs out to nothing a corner may have no direction of its own: as the faces about it. Without one it is drawn as no number at all.
        lost = np.linalg.norm(n, axis=1) < 0.5
        if lost.any():
            face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
            about = np.zeros_like(n)
            for k in range(3):
                np.add.at(about, f[:, k], face)
            none = np.linalg.norm(about, axis=1) < 1e-14
            about[none] = v[none] * (1, 1, 0) + (0, 0, 1e-6)
            n = np.where(lost[:, None], unit(about * 1e6), n)
        v, n, t, f = up(v), up(n), t.astype("<f4"), f.astype("<u4").ravel()
        first = len(acc)
        for a, kind, target in ((v, "VEC3", 34962), (n, "VEC3", 34962), (t, "VEC2", 34962), (f, "SCALAR", 34963)):
            views.append(dict(buffer=0, byteOffset=len(blobs), byteLength=a.nbytes, target=target))
            d = dict(bufferView=len(views) - 1, componentType=5125 if kind == "SCALAR" else 5126, count=len(a), type=kind)
            if len(acc) == first:
                d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
            acc.append(d)
            blobs += a.tobytes()
        attributes = dict(POSITION=first, NORMAL=first + 1, TEXCOORD_0=first + 2)
        for key, a, kind in (("JOINTS_0", bones[0], 5121), ("WEIGHTS_0", bones[1], 5126)) if bones else ():
            a = a.astype("u1" if kind == 5121 else "<f4")
            attributes[key] = len(acc)
            views.append(dict(buffer=0, byteOffset=len(blobs), byteLength=a.nbytes, target=34962))
            acc.append(dict(bufferView=len(views) - 1, componentType=kind, count=len(a), type="VEC4"))
            blobs += a.tobytes()
        meshes.append(dict(name=name, primitives=[dict(attributes=attributes, indices=first + 3)]))
    nodes = [dict(mesh=i, name=m["name"], extras={}) for i, m in enumerate(meshes)]
    doc = dict(asset=dict(version="2.0", generator="aurelith forge.py"), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blobs))])
    j = json.dumps(doc).encode()
    j += b" " * (-len(j) % 4)
    with open(path, "wb") as o:
        o.write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(blobs)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(blobs), 0x004E4942) + blobs)
