"""What armours 3 and 4 share (#295): a white dragon's head as a shoulder with a broad cap and two lames, and a skirt of white scales.

  import dragon_parts as dp
  dp.shoulder(suit)                                   # armour 4's: large, over the shoulder's edge, looking outward and a little forward
  dp.shoulder(suit, at=(104, 158, 1104), size=0.72, turn=40, lame=0.9, skip=("frill",), gape=12)
  dp.skirt(suit)                                      # an apron before and behind, a flank on each side

Numbers are pixels of the sheets in armour 1's scale: d from the middle, y down, s in the side view. Everything is made on the left and
mirrored. Heads are lofts over control lines (crown, brow, eye, cheek, lip, palate), half a head each, whose chart its other half shares;
horns, spikes, teeth and scales are a few charts used many times over, so that they stay sharp.
"""
import math

import numpy as np

import forge as fo
from forge import PX, Arches, Tube, X, Y, Z, crease, curve, mix, ridge, step

# ================================================================ paint

WHITE = (206, 204, 209)


def ivory(c, seed, tone=WHITE, metal=0.0):
    """Worn white enamel over sculpted plate: bright edges, grey hollows, strokes along the form; `gilt` is gold, `dark` a hollow."""
    su, sv = c.su + seed * 1.3, c.sv + seed * 0.7
    cloud = fo.fbm(su * 26, sv * 20, seed, 3)
    stroke = fo.fbm(su * 150, sv * 22, seed + 5, 3)
    grain = fo.fbm(su * 420, sv * 420, seed + 9, 2)
    wear = np.clip(fo.blur(np.clip(c.bend / 420, -0.7, 1).astype(np.float32), 1), 0, 1)
    sunk = np.clip(-c.bend / 380, 0, 1)
    col = np.array(tone, float) * (0.84 + 0.2 * cloud + 0.13 * (stroke - 0.5) + 0.05 * (grain - 0.5))[..., None]
    col = mix(col, (246, 244, 244), np.clip(0.8 * wear + 0.5 * c.mark.get("line", 0), 0, 0.9))
    col = mix(col, (74, 72, 84), np.clip((1 - c.ao) ** 1.15 * 0.95 + 0.42 * sunk + c.mark.get("shade", 0), 0, 0.86))
    k = np.clip(c.mark.get("dark", 0 * c.u), 0, 1)
    col = mix(col, (13, 9, 9), k)
    c.col, c.rough, c.metal = col, np.clip(0.42 + 0.16 * (cloud - 0.5) - 0.08 * wear + 0.3 * k, 0.25, 0.95), np.full(k.shape, metal) * (1 - k)
    g = np.maximum(c.mark.get("gold", 0 * c.u), np.maximum(c.mark["rim"], c.mark.get("rivet", 0)))
    fo.gilt(c, np.clip(g, 0, 1) * (1 - k), seed)


def mane(c, seed):
    """A shade darker than the face, so that from afar the head is one light shape and not a tuft."""
    ivory(c, seed, (176, 174, 183))


def golden(c, seed):
    c.rough, c.metal, c.col = np.zeros(c.u.shape), np.ones(c.u.shape), np.zeros((*c.u.shape, 3))
    fo.gilt(c, np.ones(c.u.shape), seed)


def glow(c, seed):
    """An eye that burns: for now a bright paint, near white in its middle."""
    r = np.hypot(c.u * 2 - 1, c.v * 2 - 1) if c.mark.get("round") is None else c.mark["round"]
    c.col = mix((236, 250, 255), (64, 158, 255), np.clip(r, 0, 1) ** 1.6)
    c.rough, c.metal = np.full(c.u.shape, 0.3), np.zeros(c.u.shape)
    c.ao = np.ones(c.u.shape)


# ================================================================ surfaces


def loft(lines, at, soft=0.62):
    """A surface over control lines: each a row of points, all with the same stations. u runs across them (at their places `at`), v along.
    `soft` under 1 leaves an edge on every line, as a chisel does."""
    a = np.asarray(lines, float)
    n, s = a.shape[:2]
    along = curve(np.linspace(0, 1, s), a.transpose(1, 0, 2).reshape(s, -1))
    at = np.asarray(at, float)

    def P(u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        q = along(v).reshape(*v.shape, n, 3)
        i = np.clip(np.searchsorted(at, u, side="right") - 1, 0, n - 2)
        get = lambda j: np.take_along_axis(q, np.clip(j, 0, n - 1)[..., None, None].repeat(3, -1), -2)[..., 0, :]
        p0, p1, p2, p3 = get(i - 1), get(i), get(i + 1), get(i + 2)
        t = ((u - at[i]) / (at[i + 1] - at[i]))[..., None]
        m1, m2 = (p2 - p0) / 2, (p3 - p1) / 2
        t2, t3 = t * t, t * t * t
        round_ = (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2
        return (p1 * (1 - t) + p2 * t) * (1 - soft) + round_ * soft

    return P


def over(S, e=1e-3):
    """S(p, q) with a third argument: metres out along its normal."""

    def f(p, q, out, sign=1.0):
        a, b = S(p + e, q) - S(p - e, q), S(p, q + e) - S(p, q - e)
        return S(p, q) + fo.unit(np.cross(a, b)) * sign * np.broadcast_to(out, np.shape(p))[..., None]

    return f


TILE = curve([0, 0.3, 0.6, 0.8, 0.92, 1], [0.92, 1.0, 1.0, 0.74, 0.36, 0.014])
SHIELD = curve([0, 0.3, 0.55, 0.78, 0.92, 1], [0.86, 1.0, 0.94, 0.6, 0.24, 0.012])


def scale_relief(c):
    x = np.abs(c.u * 2 - 1)
    ridge(c, x * c.w * c.texel * 0.5 * np.clip(1.4 - c.v, 0.4, 1), 0.0022, 0.0009)
    c.H += 0.0011 * (fo.fbm(c.su * 60, c.sv * 9, 5, 2) - 0.5)
    c.mark["shade"] = 0.75 * step(0.5, 0.12, c.v)


def tile_relief(c):
    """A tile of a lame: gold along its hem only, a dark seam where it meets the next."""
    x = np.abs(c.u * 2 - 1)
    ridge(c, x * c.w * c.texel * 0.5, 0.0026, 0.0008)
    e = np.minimum(c.edge["u0"], c.edge["u1"])
    low = step(0.5, 0.62, c.v)
    k = step(0.0078, 0.0066, e) * low
    c.H += k * 0.0032 * np.sqrt(np.clip(1 - ((e - 0.0036) / 0.0042) ** 2, 0, 1)) - 0.0008 * np.exp(-(((e - 0.0088) / 0.0016) ** 2)) * low
    c.mark["gold"] = k
    c.H += 0.0013 * (fo.fbm(c.su * 60, c.sv * 9, 5, 2) - 0.5)
    c.mark["shade"] = np.maximum(0.7 * step(0.5, 0.12, c.v), 0.5 * step(0.005, 0.0, e) * (1 - low))


def scale(suit, name, bone, S, p, q0, q1, half, base=0.0015, lift=0.008, sign=1.0, share=None, mirror=True, lean=0.0, shape=SHIELD, **k):
    """One shingle on a surface S(p, q): root at q0, its point at q1, `half` wide in p; its point stands off by `lift`."""
    f = over(S)

    def P(u, v):
        x = 2 * u - 1
        o = base + lift * v**1.3 + 0.0035 * (1 - np.abs(x)) * (0.35 + v) * (1 - v**6)
        return f(p + x * half * shape(v) + lean * v, q0 + (q1 - q0) * v, o, sign)

    got = suit.add(name, bone, P, [0, 0.5, 1], [0, 0.42, 0.76, 1], paint=ivory, lip=False, mirror=mirror, share=share, **{"rim": ("u0", "u1"), "relief": scale_relief, "bead": (0.0052, 0.0021), "open_": 0.5, "dense": 1.5, **k})
    got.u = np.array([0, 0.5, 1.0])
    return got


# ================================================================ the head

D0, Y0, S0, TURN = 118.0, 160.0, 1116.0, math.radians(23)

# As the sheet's front view shows them (its near side): (d, y, distance from the head's own middle), from the nape to the lip's front.
CROWN = [(92, 139, 0), (108, 127, 0), (120, 122, 0), (132, 121.5, 0), (143, 124, 0), (153, 128, 0), (162, 134, 0), (170, 143, 0), (177.5, 153, 0), (185, 158.5, 0), (191, 165.5, 0), (192.5, 176, 0), (190, 187, 0)]
BROW = [(92, 141, 14), (108, 131, 18), (120, 127, 20), (132, 127, 21.5), (143, 129.5, 22.5), (153, 134.5, 22.5), (162, 141.5, 20.5), (170, 149.5, 16), (177.5, 156.5, 9.5), (185, 160, 7.7), (190.5, 165.5, 6.2), (192, 176, 4.0), (190, 187, 0)]
LID = [(92, 148, 20), (108, 141, 23), (120, 139.5, 24), (132, 140.5, 24), (143, 143.5, 22.5), (153, 147.5, 19.5), (162, 152.5, 16), (170, 157, 12.5), (177.5, 161.5, 10), (185, 165, 9.0), (189.5, 170.5, 7.0), (191, 178, 4.3), (190, 187, 0)]
EYE = [(92, 153, 22), (108, 147.5, 25), (120, 146.5, 26), (132, 147.5, 25.5), (143, 150.5, 21.5), (153, 153.5, 18), (162, 157, 15.5), (170, 161, 13), (177.5, 165, 11.5), (185, 169.5, 9.9), (189, 175, 7.0), (190.5, 180.5, 4.3), (190, 187, 0)]
CHEEK = [(92, 159, 23), (108, 154.5, 27), (120, 153.5, 29.5), (132, 154, 30), (143, 156.5, 27.5), (153, 159, 24), (162, 162, 20.5), (170, 166.5, 17), (178, 171.5, 14.5), (184.5, 176.5, 11.7), (188.5, 180.5, 7.8), (190, 184, 4.3), (190, 187, 0)]
LIP = [(92, 167, 20), (108, 164.5, 24), (120, 164.5, 26.5), (132, 164, 26.5), (141, 164, 25), (152, 167, 22.5), (161, 171.5, 20), (170, 177.5, 17.5), (178.5, 184, 15), (184, 188.5, 10.8), (187.5, 190, 6.6), (189.3, 189.5, 3.2), (190, 187, 0)]
GUM = [(92, 169, 16), (108, 166, 20), (120, 166, 21.5), (132, 165.5, 21.5), (141, 164.5, 20.5), (152, 166, 18.5), (161, 170, 16.5), (170, 175.5, 14), (178, 181.5, 11.5), (183, 186, 8.1), (186.5, 188.5, 4.7), (188.5, 189, 2.2), (189.8, 187.5, 0)]
PALATE = [(92, 170, 0), (108, 168, 0), (120, 167, 0), (132, 163, 0), (141, 160, 0), (152, 161, 0), (161, 164.5, 0), (170, 169.5, 0), (177.5, 176, 0), (182.5, 182, 0), (186, 186.5, 0), (188, 188, 0), (189.6, 187.6, 0)]
SKULL_U = [0, 0.15, 0.3, 0.42, 0.56, 0.72, 0.82, 1]

FLOOR = [(100, 170, 0), (114, 169, 0), (126, 170, 0), (136, 175.5, 0), (143.5, 184, 0), (150, 194, 0), (156, 202, 0), (162.5, 207.5, 0), (167.5, 209, 0), (171, 210, 0)]
GUM2 = [(100, 169, 16), (114, 167, 20), (126, 167.5, 21), (137, 171, 19.5), (145, 180, 17), (151.5, 190.5, 15), (157.5, 199.5, 12.5), (163.5, 205, 9.5), (168.5, 207, 5.5), (171, 209.5, 0)]
LIP2 = [(100, 166, 21), (114, 164.5, 25.5), (127, 165, 27), (139, 168, 25), (147.5, 178, 22), (154.5, 189.5, 19), (160, 199, 16.5), (165.5, 204.5, 13), (170.5, 206.7, 7.5), (172, 209.5, 0)]
SIDE2 = [(100, 175, 23), (114, 173.5, 28.5), (126, 175, 30), (136, 179, 28), (143.5, 187.5, 24.5), (150, 198, 21.5), (156, 206.5, 18.5), (162.5, 212, 14.5), (169.5, 213, 8), (172, 212.5, 0)]
CHIN = [(100, 188, 19), (113, 189, 23), (123, 190.5, 23.5), (132, 192.5, 22), (140.5, 197.5, 19), (148, 207, 16), (154, 215.5, 13.5), (160.5, 221, 10), (168, 219, 5.5), (171.5, 214, 0)]
KEEL = [(100, 192, 0), (113, 193, 0), (123, 194.5, 0), (132, 196.5, 0), (140.5, 201.5, 0), (148, 211, 0), (154, 219.5, 0), (160.5, 224.5, 0), (168, 220.5, 0), (171.5, 214, 0)]
JAW_U = [0, 0.2, 0.3, 0.56, 0.84, 1]

# The mane's body, from the skull back over the shoulder: what the leaves lie on, so that no light falls between them.
MANE = [
    [(140, 127, 0), (115, 125, 0), (92, 124, 0), (74, 127, 0)],
    [(140, 131, 20), (115, 130, 27), (92, 128, 31), (74, 131, 31)],
    [(140, 152, 24), (115, 152, 33), (92, 150, 38), (74, 151, 38)],
    [(140, 168, 23), (115, 174, 31), (92, 177, 34), (74, 176, 33)],
    [(140, 171, 0), (115, 181, 0), (92, 184, 0), (74, 183, 0)],
]


def own(q):
    """From what the sheet's front view shows to the head's own axes: along it, up, across (pixels)."""
    q = np.asarray(q, float)
    return np.stack([(q[..., 0] - D0 + q[..., 2] * math.sin(TURN)) / math.cos(TURN), Y0 - q[..., 1], q[..., 2]], -1)


SKULL = loft([own(l) for l in (CROWN, BROW, LID, EYE, CHEEK, LIP, GUM, PALATE)], SKULL_U)
JAW = loft([own(l) for l in (FLOOR, GUM2, LIP2, SIDE2, CHIN, KEEL)], JAW_U, 0.7)
RUFF = loft([own(l) for l in MANE], [0, 0.25, 0.5, 0.75, 1])
EYE_AT, NOSTRIL = own((160, 152.2, 17)), own((184.5, 167.8, 9.2))
HINGE = own((124, 166, 0))


def skull_relief(c):
    q = SKULL(c.u, c.v)
    x, y = q[..., 0], q[..., 1]
    # The eye lies in a hollow, drawn down toward the nose.
    dx, dy = x - EYE_AT[0], y - EYE_AT[1]
    a, b = dx * 0.83 - dy * 0.56, dx * 0.56 + dy * 0.83
    r = np.hypot((a - 0.6) / 8.6, b / (3.1 - 0.13 * np.clip(a, -6, 8)))
    # On the cheek only: the forehead above it stands at the same height.
    r = np.where(c.u > 0.24, r, 9)
    c.H -= 0.0014 * step(1.3, 0.7, r)
    c.H += np.exp(-(((r - 1.5) / 0.3) ** 2)) * np.where(b > 0, 0.0042, 0.0006)
    c.mark["dark"] = 0.95 * step(1.12, 0.98, r)
    # Nostril.
    dx, dy = x - NOSTRIL[0], y - NOSTRIL[1]
    a, b = dx * 0.6 - dy * 0.8, dx * 0.8 + dy * 0.6
    r = np.where(c.u < 0.8, np.hypot(a / 3.8, (b + 0.07 * a * a) / 1.15), 9)
    c.H += 0.0017 * np.exp(-(((r - 1.5) / 0.45) ** 2)) - 0.004 * step(1.15, 0.5, r)
    c.mark["dark"] = np.maximum(c.mark["dark"], step(1.1, 0.75, r))
    # Folds of the snout and lines running back from the eye.
    for p, w, h in (([(156, 160, 0), (166, 166, 0), (177, 173, 0)], 0.0026, 0.0011), ([(160, 163, 0), (171, 172, 0), (180, 180, 0)], 0.002, 0.0008), ([(145, 145, 0), (130, 137, 0), (112, 133, 0)], 0.0028, 0.0013), ([(146, 152, 0), (131, 147, 0), (114, 146, 0)], 0.0026, 0.0012), ([(146, 138, 0), (132, 131.5, 0), (118, 129, 0)], 0.0024, 0.0011)):
        l = np.asarray(p, float)
        d = fo.far_from(x + D0 - 8, y, fo.smooth_line(np.stack([l[:, 0], Y0 - l[:, 1]], 1), 10)) * PX
        ridge(c, np.where(c.u < 0.7, d, 1), w, h)
    # A keel over the forehead, and furrows between the brows.
    along = step(0.25, 0.4, c.v) * step(0.86, 0.7, c.v)
    c.H += along * (0.0022 * np.exp(-((c.u / 0.03) ** 2)) - 0.0016 * np.exp(-(((c.u - 0.06 - 0.05 * (1 - c.v)) / 0.018) ** 2)) - 0.0012 * np.exp(-(((c.u - 0.13 + 0.06 * c.v) / 0.014) ** 2)))
    c.mark["shade"] = along * 0.35 * np.exp(-(((c.u - 0.06 - 0.05 * (1 - c.v)) / 0.02) ** 2))
    c.H += 0.0012 * (fo.fbm(c.su * 55, c.sv * 16, 8, 3) - 0.5)
    mouth = step(0.73, 0.78, c.u)
    c.mark["dark"] = np.maximum(c.mark["dark"], mouth * (0.72 + 0.28 * step(0.8, 0.95, c.u)))
    c.H += 0.002 * np.sin(c.sv / 0.0062 * np.pi) ** 2 * step(0.84, 0.9, c.u)


def jaw_relief(c):
    c.mark["dark"] = step(0.235, 0.2, c.u)
    c.mark["gold"] = step(0.2, 0.235, c.u) * step(0.315, 0.29, c.u) * step(0.28, 0.36, c.v)
    c.H += 0.0016 * np.exp(-(((c.u - 0.275) / 0.035) ** 2))
    q = JAW(c.u, c.v)
    for p in ([(128, 167), (138, 173), (146, 186), (152, 198)], [(122, 176), (134, 181), (143, 191), (149, 204)]):
        l = np.asarray(p, float)
        ridge(c, np.where(c.u > 0.36, fo.far_from(q[..., 0] + D0 - 8, q[..., 1], fo.smooth_line(np.stack([l[:, 0], Y0 - l[:, 1]], 1), 12)) * PX, 1), 0.0028, 0.0012)
    c.H += 0.0012 * (fo.fbm(c.su * 50, c.sv * 16, 12, 3) - 0.5)


def blade(points, wide, thick, leaf):
    """A horn or a spike along points of the head's own axes; its seam lies on the lower edge."""
    l = own(points)
    t = np.linspace(0, 1, len(l))
    path = curve(t, l)
    W = curve([0, 0.12, 0.35, 0.65, 0.86, 1], [0.2, 0.62, 1.0, 0.84, 0.4, 0.01]) if leaf else curve([0, 0.12, 0.3, 0.6, 0.85, 1], [0.75, 1.0, 0.88, 0.58, 0.26, 0.01])

    def P(u, v):
        v = np.asarray(v, float)
        e = 0.02
        T = fo.unit(path(np.minimum(v + e, 1)) - path(np.maximum(v - e, 0)))
        across = np.broadcast_to(np.array([0, 0, 1.0]), T.shape)
        N = fo.unit(np.cross(across, T))
        N = np.where(N[..., 1:2] < 0, -N, N) if abs(l[-1, 0] - l[0, 0]) > 4 else N
        B = np.cross(T, N)
        a = u * 2 * np.pi
        r = W(v)[..., None]
        k = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (1.35 if leaf else 1.25)
        s = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (1.5 if leaf else 1.15)
        return path(v) - N * (k * wide)[..., None] * r + B * (s * thick)[..., None] * r

    return P


def blade_relief(c):
    low = np.minimum(c.u, 1 - c.u)  # 0 on its lower edge, a half on its back
    c.H += 0.0014 * (fo.fbm(c.u * 22, c.v * 3, 4, 3) - 0.5)
    c.mark["gold"] = step(0.02, -0.02, low - 0.0 - 0.09 * step(0.3, 0.8, c.v) - 0.5 * step(0.86, 0.98, c.v))
    c.mark["shade"] = 0.5 * step(0.34, 0.0, c.v) + 0.42 * step(0.26, 0.08, low)
    c.mark["line"] = np.exp(-(((low - 0.5) / 0.03) ** 2))
    # Strokes of the chisel, drawn together at both ends.
    for at, deep in ((0.335, 0.001),):
        k = np.exp(-(((low - at - 0.03 * np.sin(c.v * 5 + at * 40)) / 0.014) ** 2)) * step(0.08, 0.3, c.v) * step(0.9, 0.6, c.v)
        c.H -= deep * k
        c.mark["shade"] = c.mark["shade"] + 140 * deep * k


#       name      points (front view: d, y, across)                                      wide thick leaf
HORNS = [
    ("browhorn", [(155, 140, 13), (148, 119, 18), (134, 96, 20)], 8.5, 7.0, False),
    ("horn", [(144, 134, 10), (113, 115, 17), (88, 106, 20), (62, 84, 21)], 12.5, 9.0, False),
    ("crest", [(132, 134, 17), (118, 117, 22), (104, 103, 23)], 7.0, 5.0, False),
    ("brow", [(176, 155, 8), (163, 145.5, 19), (147, 136, 26), (124, 126, 30)], 6.5, 5.0, True),
    ("leaf", [(150, 141, 20), (120, 130, 32), (92, 121, 37), (66, 108, 36)], 12.0, 7.0, True),
    ("leaf", [(146, 149, 22), (116, 144, 36), (88, 137, 42), (60, 122, 41)], 15.5, 7.5, True),
    ("leaf", [(138, 160, 25), (112, 159, 38), (86, 157, 43), (59, 152, 43)], 16.0, 7.5, True),
    ("leaf", [(142, 168, 26), (118, 171, 37), (97, 177, 42), (74, 188, 41)], 12.0, 7.0, True),
    ("cheek", [(168, 164, 15), (148, 159, 27), (126, 158, 31.5), (98, 164, 36)], 7.5, 5.5, True),
    ("frill", [(141, 176, 24), (122, 184, 33), (99, 198, 34)], 9.5, 6.0, True),
]


def tooth(at, tip, r):
    a, b = np.asarray(at, float), np.asarray(tip, float)
    ax = fo.unit(b - a)
    o = fo.unit(np.cross(ax, [0, 0, 1.0]))
    f = np.cross(ax, o)

    def P(u, v):
        q = u * 2 * np.pi
        k = r * (1 - v) ** 0.8 + 0.02
        return a + (b - a) * np.asarray(v)[..., None] + (o * np.cos(q)[..., None] + f * np.sin(q)[..., None]) * k[..., None]

    return P


def teeth():
    """(root, tip, radius) in the head's own axes, near side: the upper row along the gum, two fangs, the lower row and its hook."""
    up, low = [], []
    for v, long, r in ((0.45, 4.5, 1.9), (0.53, 5.0, 2.1), (0.61, 6.0, 2.3), (0.69, 10.0, 3.0), (0.79, 14.5, 3.8)):
        p = SKULL(np.array(0.765), np.array(v))
        up.append((p + [0, 1.2, 0], p + [-0.32 * long, -long, 0.02 * long], r))
    for v, long, r in ((0.48, 4.5, 1.9), (0.63, 5.5, 2.1), (0.84, 10.5, 3.0)):
        p = JAW(np.array(0.25), np.array(v))
        low.append((p + [0, -1.0, 0], p + [0.55 * long, 0.85 * long, 0.03 * long], r))
    return up, low


def _cheekbone():
    """How far out the skull stands about the eye: across, as a square function of along and up."""
    u, v = np.meshgrid(np.linspace(0.26, 0.5, 12), np.linspace(0.4, 0.6, 12))
    q = SKULL(u, v).reshape(-1, 3)
    m = lambda x, y: np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], -1)
    k = np.linalg.lstsq(m(q[:, 0] - EYE_AT[0], q[:, 1] - EYE_AT[1]), q[:, 2], rcond=None)[0]
    return lambda x, y: m(x, y) @ k


BONE = _cheekbone()


def eye(u, v):
    """A lens in the hollow, slanting toward the nose."""
    a = u * 2 * np.pi
    k = 1 - v
    x, y = np.cos(a) * 7.0 * k + 0.6, np.sin(a) * (3.1 - 0.5 * np.cos(a)) * k
    x, y = x * 0.83 + y * 0.56, -x * 0.56 + y * 0.83
    return np.stack([EYE_AT[0] + x, EYE_AT[1] + y, BONE(x, y) + 0.25 + 1.0 * (1 - k * k)], -1)


def eye_relief(c):
    c.mark["round"] = 1 - c.v


def dropped(P, deg):
    """The jaw opened further by `deg` about its joint."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))

    def f(u, v):
        q = P(u, v) - HINGE
        return np.stack([q[..., 0] * c + q[..., 1] * s, q[..., 1] * c - q[..., 0] * s, q[..., 2]], -1) + HINGE

    return f


def ruff_relief(c):
    """Strands from the skull backward."""
    c.H += 0.003 * np.abs(np.sin(c.u * 7 * np.pi + 1.4 * c.v)) + 0.0012 * (fo.fbm(c.su * 50, c.sv * 14, 21, 3) - 0.5)
    c.mark["shade"] = 0.3 + 0 * c.u


def placed(at, size, turn, tilt):
    """From the head's own axes to the suit's metres."""
    t, p = math.radians(turn), math.radians(tilt)
    c, s = math.cos(t), math.sin(t)

    def f(q):
        l, u, w = q[..., 0], q[..., 1], q[..., 2]
        l, u = l * math.cos(p) + u * math.sin(p), u * math.cos(p) - l * math.sin(p)
        return np.stack([X(at[0]) + (l * c - w * s) * size * PX, Y(at[2]) - (l * s + w * c) * size * PX, Z(at[1]) + u * size * PX], -1)

    return f


def head(suit, at=(D0, Y0, S0), size=1.0, turn=23.0, tilt=0.0, bone="upperArm/shoulder", skip=(), gape=0.0):
    """The dragon's head. `at`: where its nape's middle stands (d, y, s); `turn`: degrees from outward to forward; `tilt`: the snout lower;
    `skip`: names of HORNS to leave out; `gape`: degrees the jaw opens further than armour 4's."""
    put = placed(at, size, turn, tilt)
    flip = np.array([1, 1, -1.0])
    names = {q.name for q in suit.pieces}

    def both(name, P, *a, share=None, middle=False, facing=False, **k):
        """A piece of the near side and its twin on the far side, one chart for both."""
        first = share or name
        for side in ((1,) if middle else (1, -1)):
            new = first not in names
            n = first if new else f"{name}-{len(suit.pieces)}"
            names.add(n)
            if facing:
                o = np.array([0, 0, 0.0])
                k["out"] = tuple(put(np.array([0, 0, 1.0 * side])) - put(o))
            suit.add(n, bone, (lambda u, v, side=side: put(P(u, v) * (flip if side < 0 else 1))), *a, share=None if new else first, lip=False, **k)

    v = [0, 0.09, 0.17, 0.25, 0.33, 0.41, 0.46, 0.5, 0.56, 0.62, 0.68, 0.75, 0.82, 0.88, 0.94, 1]
    both("dragon-skull", SKULL, [0, 0.15, 0.3, 0.42, 0.56, 0.64, 0.72, 0.82, 1], v, relief=skull_relief, paint=ivory, dense=1.7, open_=0.35)
    both("dragon-jaw", dropped(JAW, gape), [0, 0.2, 0.3, 0.43, 0.56, 0.7, 0.84, 1], [0, 0.12, 0.23, 0.34, 0.45, 0.56, 0.67, 0.78, 0.89, 1], relief=jaw_relief, paint=ivory, dense=1.5, open_=0.35)
    both("dragon-ruff", RUFF, [0, 0.16, 0.33, 0.5, 0.67, 0.84, 1], [0, 0.33, 0.67, 1], relief=ruff_relief, paint=mane, dense=0.8, open_=0.3)
    both("glow-dragon-eye", eye, 8, [0, 0.4, 1], relief=eye_relief, paint=glow, dense=2.5, facing=True)
    for name, pts, wide, thick, leaf in HORNS:
        if name not in skip:
            both(f"dragon-{name}", blade(pts, wide, thick, leaf), [0, 0.25, 0.5, 0.75, 1] if leaf else [0, 0.14, 0.32, 0.5, 0.68, 0.86, 1], [0, 0.14, 0.36, 0.64, 0.86, 1], relief=blade_relief, paint=mane if name in ("leaf", "frill") else ivory, dense=1.4, open_=0.28, middle=pts[0][2] == 0)
    up, low = teeth()
    for i, (a, b, r) in enumerate(up + low):
        both("dragon-tooth", dropped(tooth(a, b, r), gape if i >= len(up) else 0.0), 4, 1, paint=golden, dense=2.0, open_=0.6)


# ================================================================ the lames under it

CAP = Arches([(0.0, (76, 131), (64, 158), 1066, 1170, 1.0, 1.0), (0.2, (90, 138), (66, 168), 1060, 1175, 0.95, 1.05), (0.45, (108, 154), (69, 180), 1054, 1180, 0.85, 1.15), (0.7, (126, 184), (74, 192), 1053, 1182, 0.8, 1.3), (0.9, (142, 214), (80, 202), 1056, 1180, 0.78, 1.45), (1.0, (152, 236), (85, 208), 1058, 1178, 0.76, 1.5)])
SECOND = Arches([(0, (118, 196), (86, 204), 1076, 1164, 0.78, 1.4), (0.5, (136, 226), (92, 222), 1072, 1166, 0.76, 1.4), (1, (152, 260), (98, 240), 1070, 1165, 0.74, 1.4)], 86)
THIRD = Arches([(0, (118, 226), (94, 230), 1080, 1160, 0.78, 1.3), (0.5, (132, 248), (101, 246), 1077, 1161, 0.76, 1.3), (1, (147, 274), (107, 260), 1075, 1160, 0.74, 1.3)], 86)


# One plate each: (name, hoops, bone, its upper edge, how far it stands off, its hem from before to behind as (u, v), seams of its slates).
COLLAR = ("scale-collar", CAP, "/shoulder", 0.14, 0.011, ((0, 0.6), (0.1, 0.8), (0.22, 0.66), (0.36, 0.8), (0.5, 0.7), (0.64, 0.8), (0.78, 0.66), (0.9, 0.78), (1, 0.6)), (0.22, 0.78))
PLATES = (
    COLLAR,
    ("scale-cap", CAP, "/shoulder", 0.3, 0.006, ((0, 0.9), (0.085, 1.0), (0.17, 0.96), (0.265, 1.05), (0.36, 0.99), (0.5, 1.08), (0.64, 0.99), (0.735, 1.05), (0.83, 0.96), (0.915, 1.0), (1, 0.9)), (0.17, 0.36, 0.64, 0.83)),
    ("scale-lame-2", SECOND, "", 0.0, 0.004, ((0, 0.86), (0.13, 1.02), (0.28, 0.95), (0.5, 1.06), (0.72, 0.95), (0.87, 1.02), (1, 0.86)), (0.25, 0.42, 0.58, 0.75)),
    ("scale-lame-3", THIRD, "", 0.0, 0.004, ((0, 0.86), (0.13, 1.02), (0.28, 0.95), (0.5, 1.06), (0.72, 0.95), (0.87, 1.02), (1, 0.86)), (0.25, 0.42, 0.58, 0.75)),
)


def slates(seams):
    """A plate wrought as if of broad slates, each lying over its neighbour toward the middle."""

    def relief(c):
        k = step(0.05, 0.4, c.v)
        for s in seams:
            at = s + (0.5 - s) * 0.3 * (1 - c.v)
            d = (c.u - at) * c.w * c.texel * (1 if s < 0.5 else -1)
            c.H += k * 0.0036 * step(-0.0022, 0.0022, d)
            c.H -= k * 0.0018 * np.exp(-(((d + 0.0026) / 0.002) ** 2))
            c.mark["shade"] = np.maximum(c.mark.get("shade", 0), 0.9 * k * np.exp(-(((d + 0.003) / 0.0065) ** 2)) * (d < 0.001))
        c.H += 0.0016 * (fo.fbm(c.su * 40, c.sv * 7, 5, 3) - 0.5)
        c.mark["shade"] = np.maximum(c.mark.get("shade", 0), 0.45 * step(0.5, 0.1, c.v))

    return relief


def lames(suit, size=1.0, move=(0, 0, 0), bone="upperArm", middle=(104, 190, 1121), plates=PLATES):
    """A cap over the shoulder and two lames beneath, each one broad plate with a pointed hem of gold. `size` about `middle` (d, y, s), then
    moved by `move`."""
    c0 = np.array([X(middle[0]), Y(middle[2]), Z(middle[1])])
    c1 = c0 + np.array([move[0], move[2], -move[1]]) * PX

    def on(A):
        # Even steps along the hoop; past its ends it runs straight on.
        k = np.linspace(0, 1, 90)
        far = np.linalg.norm(np.diff(A(k, np.full(90, 0.75)), axis=0), axis=1)
        even = curve(np.concatenate([[0], np.cumsum(far)]) / far.sum(), k)

        def S(u, v):
            u = even(u)
            u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
            w = np.clip(v, 0, 1)
            return c1 + (A(np.clip(u, 0, 1), w) + (A(np.clip(u, 0, 1), np.ones_like(w)) - A(np.clip(u, 0, 1), np.full_like(w, 0.9))) * ((v - w) * 10)[..., None] - c0) * size

        return S

    for i, (name, A, b, top, base, hem, seams) in enumerate(plates):
        f = over(on(A))
        hu, hv = zip(*hem)

        def P(u, v, f=f, hu=hu, hv=hv, top=top, base=base):
            low = np.interp(u, hu, hv)
            keel = 0.016 * np.clip(1 - np.abs(np.asarray(u) - 0.5) / 0.3, 0, 1) * v  # so that the point in the middle has two faces, not one seen edge-on
            return f(u, top + (low - top) * v, base + 0.009 * np.asarray(v) ** 1.6 + keel, -1.0)

        suit.add(name, bone + b, P, list(hu), [0, 0.3, 0.6, 0.82, 1], rim=("v1", "u0", "u1") if i else ("v0", "v1", "u0", "u1"), relief=slates(seams), paint=ivory, out=(1, 0, 0.5), bead=(0.0085, 0.0036), dense=0.9, open_=0.4).gilt = True


def shoulder(suit, at=(D0, Y0, S0), size=1.0, turn=23.0, tilt=0.0, lame=1.0, move=(0, 0, 0), skip=(), **k):
    """Head and lames. `lame`: the lames' size, `move`: where they go from armour 4's place (d, y, s)."""
    lames(suit, lame, move)
    head(suit, at, size, turn, tilt, skip=skip, **k)


# ================================================================ the skirt

SKIRT = Tube([(300, 0, 58, 1031, 1128, 0.03), (318, 0, 66, 1030, 1134, 0.03), (330, 0, 75, 1029, 1140, 0.03), (345, 0, 84, 1028, 1148, 0.03), (365, 0, 92, 1026, 1156, 0.03), (385, 0, 98, 1024, 1162, 0.03), (405, 0, 103, 1023, 1166, 0.03), (430, 0, 108, 1022, 1169, 0.03), (460, 0, 112, 1021, 1171, 0.03), (485, 0, 114, 1021, 1172, 0.03)], mid=1094, back_wedge=0.02, box=0.84)
# (d, where its point hangs), from the top; rows above lie over rows beneath.
APRON = [(21, 346), (0, 368), (41, 362), (21, 380), (0, 401), (41, 398), (21, 420), (0, 441)]
APRON_BACK = [(23, 356), (0, 375), (44, 372), (23, 386), (0, 404), (44, 399), (23, 414), (0, 433), (44, 427), (23, 443), (0, 466)]


def apron(suit, tube=SKIRT, rows=APRON, back=False, half=21.0, tall=50.0, out=-0.004, drop=0.0, bone="hips", tag=""):
    """Scales that hang before the belly (or behind), set by their distance from the middle and where each point hangs."""
    name = "apron" + ("-back" if back else "") + tag
    r = curve(np.linspace(300, 485, 30), tube.r(np.linspace(300, 485, 30))[:, 0] / PX)

    def S(p, q):
        a = np.degrees(np.arcsin(np.clip(np.abs(p) / r(q), 0, 0.999) ** (1 / tube.box))) * np.sign(p)
        return tube.at(180 - a if back else a, q, out)

    # Across the middle the power bends the angle: measured a step wide.
    f = lambda p, q: S(p, q)
    last = max(y for _, y in rows)
    for i, (d, y) in enumerate(rows):
        first = f"{name}-scale"
        low = (last - y) / 100
        scale(suit, first if i == 0 else f"{name}-{i}", bone, f, float(d), y + drop - tall, y + drop, half, base=0.001 + 0.003 * low, lift=0.0075, sign=1.0 if back else -1.0, share=None if i == 0 else first, mirror=d != 0, out=(0, 1 if back else -1, 0.3))
    # What lies behind them where they part.
    wide = max(d for d, _ in rows) + half * 0.55
    top, end = 318, lambda u: last - 32 - 40 * np.abs(2 * u - 1)
    suit.add(f"{name}-ground", bone, lambda u, v: f((2 * u - 1) * wide, top + (end(u) - top) * v), [0, 0.25, 0.5, 0.75, 1], [0, 0.35, 0.7, 1], mat="mail", relief=fo.rings, lip=False, mirror=False, dense=0.35, out=(0, 1 if back else -1, 0))


FRONT_RAIL = curve([318, 330, 345, 372, 395, 410, 430], [38, 41, 46, 57, 66, 76, 92])
BACK_RAIL = curve([318, 330, 345, 372, 395, 410, 430], [35, 39, 44, 54, 63, 72, 90])
HEM = curve([0, 0.12, 0.3, 0.5, 0.68, 0.85, 1], [397, 413, 434, 452, 458, 440, 409])


def flanks(suit, tube=SKIRT, hem=HEM, front=FRONT_RAIL, rear=BACK_RAIL, top=316.0, cols=4, rows=6, out=0.004, bone="hips>upperLeg", drop=0.0, hold=1.0):
    """The sides: a ground, scales in staggered rows that fan out with the rails, and a rail of gold round it. `hold` under 1 draws in what
    of a scale would stand out past a rail (1: as it falls)."""
    r = lambda q: np.interp(q, np.linspace(300, 485, 30), tube.r(np.linspace(300, 485, 30))[:, 0] / PX)
    angle = lambda d, q: np.degrees(np.arcsin(np.clip(d / r(q), 0, 0.98) ** (1 / tube.box)))

    def S(u, v, o=0.0):
        u, v = np.asarray(u, float), np.asarray(v, float)
        q = top + (hem(np.clip(u, 0, 1)) + drop - top) * v
        # The rails are lines of the front view: what stands beside them follows, less and less.
        lo, hi = angle(front(q - drop * v), q), 180 - angle(rear(q - drop * v), q)
        a = lo + (hi - lo) * u
        return tube.at(a, q, out + o)

    suit.add("flank-ground", bone, lambda u, v: S(0.02 + 0.96 * u, 0.98 * v, -0.004), [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1], [0, 0.35, 0.7, 1], paint=lambda c, seed: ivory(c, seed, (168, 166, 172)), lip=False, dense=0.35, open_=0.5)
    suit.add("flank-lining", bone, lambda u, v: S(0.02 + 0.96 * u, v, -0.006), [0, 0.15, 0.4, 0.7, 1], [0, 0.35, 0.7, 1], mat="cloth", lip=False, dense=0.2, out=(-1, 0, 0))
    first = True
    for j in range(rows):
        tip = 0.3 + 0.7 * j / (rows - 1)
        n = cols if j % 2 else cols + 1
        for i in range(n):
            u = (i + 0.5) / cols if j % 2 else i / cols
            u = min(max(u, 0.045), 0.955)
            scale(suit, "flank-scale" if first else f"flank-{j}-{i}", bone, S if hold == 1 else lambda p, q: S(np.where(p < 0, p * hold, np.where(p > 1, 1 + (p - 1) * hold, p)), q), u, tip - 0.42, tip - 0.01, 0.6 / cols, base=0.0005, lift=0.0075, sign=-1.0, share=None if first else "flank-scale", out=(1, 0, 0.3))
            first = False

    path = curve([0, 0.1, 0.2, 0.3, 0.36, 0.45, 0.55, 0.65, 0.72, 0.8, 0.9, 1], [(0, 0.02), (0, 0.35), (0, 0.68), (0, 0.97), (0.06, 1), (0.25, 1), (0.5, 1), (0.75, 1), (0.94, 1), (1, 0.97), (1, 0.5), (1, 0.02)])

    def rail(u, v):
        p = path(u)
        e = 0.004
        here = S(p[..., 0], p[..., 1])
        t = fo.unit(S(*np.moveaxis(path(np.minimum(u + e, 1)), -1, 0)) - S(*np.moveaxis(path(np.maximum(u - e, 0)), -1, 0)))
        up = np.stack([here[..., 0] * 1.0, here[..., 1] - 0.0, 0 * u], -1)
        n = fo.unit(up - t * (up * t).sum(-1, keepdims=True))
        w = np.cross(n, t)
        a = np.pi * v
        return here + w * (np.cos(a) * 0.0068)[..., None] + n * (0.006 + np.sin(a) * 0.0058)[..., None]

    suit.add("flank-rail", bone, rail, [0, 0.1, 0.2, 0.27, 0.3, 0.33, 0.36, 0.45, 0.55, 0.65, 0.72, 0.76, 0.8, 0.84, 0.9, 1], [0, 0.3, 0.7, 1], paint=golden, mat="brass", lip=False, dense=1.0, open_=0.5, out=(1, 0, 0.3))


def skirt(suit, drop=0.0, **k):
    """Apron before, apron behind, flanks. `drop`: everything hangs so much lower (pixels)."""
    apron(suit, drop=drop)
    apron(suit, rows=APRON_BACK, back=True, drop=drop)
    flanks(suit, drop=drop, **k)
