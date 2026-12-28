"""Trees, bushes, grass and flowers."""
import math

import bpy
import numpy as np

import kit
from kit import Soup, collection, fbm, noise, place, smooth, srgb

UP = np.array([0, 0, 1.0])


def unit(v):
    v = np.asarray(v, np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def tube(soup, pts, radii, col, sides=10, flare=0.0, lump=0.08, seed=0, tip=True, moss=None):
    """A limb along `pts`. Colour is (dark, light), painted by side and noise."""
    pts, radii = np.asarray(pts, np.float64), np.asarray(radii, np.float64)
    n = len(pts)
    tan = unit(np.gradient(pts, axis=0))
    ref = np.array([1.0, 0, 0]) if abs(tan[0][0]) < 0.8 else np.array([0, 1.0, 0])
    a = np.linspace(0, math.tau, sides, endpoint=False)
    ring, nor = [], []
    u = unit(np.cross(tan[0], ref))
    for i in range(n):
        u = unit(u - tan[i] * np.dot(u, tan[i]))
        w = np.cross(tan[i], u)
        d = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w
        r = radii[i] * (1 + lump * noise(np.concatenate([np.cos(a)[:, None] * 1.6, np.sin(a)[:, None] * 1.6, np.full((sides, 1), i * 0.35)], 1), 1.0, seed))
        if flare > 0:
            t = i / (n - 1)
            r = r * (1 + flare * math.exp(-t * 9) * (0.7 + 0.6 * np.cos(a * 5 + seed) ** 2))
        ring.append(pts[i] + d * r[:, None])
        nor.append(d)
    v = np.concatenate(ring)
    nn = np.concatenate(nor)
    k = np.arange(sides)
    k2 = (k + 1) % sides
    f = np.concatenate([np.stack([i * sides + k, i * sides + k2, (i + 1) * sides + k2, (i + 1) * sides + k], 1) for i in range(n - 1)])
    g = 0.5 + 0.5 * fbm(v * np.array([2.2, 2.2, 0.35]), 1.6, 3, seed + 5)
    c = np.array(col[0]) + (np.array(col[1]) - np.array(col[0])) * g[:, None]
    if moss is not None:
        m = smooth(nn[:, 2] * 0.6 + 0.5 * noise(v, 1.3, seed + 9) - v[:, 2] * 0.18 + 0.35, 0.1, 0.6)[:, None]
        c = c * (1 - m) + np.array(moss) * m
    soup.add(v, f, c, n=nn)
    if tip:
        soup.add(np.concatenate([ring[-1], [pts[-1] + tan[-1] * radii[-1]]]), np.stack([k, k2, np.full(sides, sides)], 1), c[-sides:][list(range(sides)) + [0]], n=np.concatenate([nor[-1], [tan[-1]]]))


def curve(a, b, bend, n=9, sag=0.0):
    """From a to b, leaving along `bend`."""
    a, b, bend = map(lambda q: np.asarray(q, np.float64), (a, b, bend))
    t = np.linspace(0, 1, n)[:, None]
    m = a + bend
    p = (1 - t) ** 2 * a + 2 * t * (1 - t) * m + t * t * b
    p[:, 2] -= (np.sin(t[:, 0] * math.pi) * sag)
    return p


def fib(n, rnd):
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    a = i * 2.399963 + rnd.uniform(0, 6)
    r = np.sqrt(np.maximum(0, 1 - z * z))
    return np.stack([np.cos(a) * r, np.sin(a) * r, z], 1)


def cards(soup, at, face, size, col, normals, rnd, stretch=1.0, spin=None, bend=0.18):
    """Leaf cards: a quad pair folded a little along its middle, lit by `normals`."""
    n = len(at)
    face = unit(face)
    ref = unit(rnd.normal(size=(n, 3)))
    u = unit(np.cross(face, ref))
    w = np.cross(face, u)
    if spin is not None:  # `spin`: where the card's top points
        w = unit(spin - face * (spin * face).sum(1, keepdims=True))
        u = np.cross(w, face)
    s = np.broadcast_to(np.asarray(size, np.float64), (n,))[:, None]
    fold = face * s * bend
    q = [at - u * s - w * s * stretch - fold, at - w * s * stretch + fold, at + u * s - w * s * stretch - fold,
         at - u * s + w * s * stretch - fold, at + w * s * stretch + fold, at + u * s + w * s * stretch - fold]
    v = np.stack(q, 1).reshape(-1, 3)
    b = np.arange(n)[:, None] * 6
    f = np.concatenate([b + np.array([0, 1, 4, 3]), b + np.array([1, 2, 5, 4])])
    uv = np.tile(np.array([[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1]], np.float32), (n, 1))
    nn = np.repeat(unit(normals), 6, 0)
    soup.add(v, f, np.repeat(col, 6, 0), uv, nn)


class Crown:
    """Leaves over a set of lobes (ellipsoids), coloured as one lit mass."""

    def __init__(self, lobes, colors, seed=1):
        self.lobes = [(np.array(c, np.float64), np.array(r, np.float64)) for c, r in lobes]
        self.colors = [np.array(srgb(c) if isinstance(c, int) else c) for c in colors]  # low/inner, mid, high
        self.rnd = np.random.default_rng(seed)
        self.seed = seed
        lo = min(c[2] - r[2] for c, r in self.lobes)
        hi = max(c[2] + r[2] for c, r in self.lobes)
        self.lo, self.hi = lo, hi
        self.mid = np.mean([c for c, _ in self.lobes], 0) - np.array([0, 0, (hi - lo) * 0.22])

    def points(self, density):
        """Where leaves sit: positions, soft normals, tone (0 low … 1 lit top), depth (0 inside … 1 skin)."""
        rnd = self.rnd
        at, nor, depth, lobe_t, puff = [], [], [], [], []
        for k, (c, r) in enumerate(self.lobes):
            area = 4 * math.pi * ((r[0] * r[1]) ** 1.6 / 3 + (r[0] * r[2]) ** 1.6 / 3 + (r[1] * r[2]) ** 1.6 / 3) ** (1 / 1.6)
            n = max(12, int(area * density))
            d = fib(n, rnd)
            d = unit(d + rnd.normal(size=d.shape) * 0.09)
            shell = rnd.choice([1.0, 0.86, 0.66], n, p=[0.66, 0.24, 0.1])
            bump = 1 + 0.13 * noise(d * 2.1 + k * 7.3, 1.0, self.seed)
            p = c + d * r * (shell * bump + rnd.uniform(-0.05, 0.07, n))[:, None]
            keep = np.ones(n, bool)
            for j, (c2, r2) in enumerate(self.lobes):
                if j != k:
                    keep &= np.linalg.norm((p - c2) / r2, axis=1) > 0.72
            keep &= ~((d[:, 2] < -0.55) & (rnd.random(n) < 0.6))
            o = unit(d / r * r.mean())
            nor.append(unit(o * 1.0 + unit(p - self.mid) * 0.3 + UP * 0.12)[keep])
            # Each clump is lit by itself: pale on its crown, deep where it sits on the one below.
            puff.append(smooth(d[:, 2] + 0.35 * noise(d * 2.6 + k * 3.1, 1.0, self.seed + 9), -0.35, 0.6)[keep])
            at.append(p[keep])
            depth.append(np.clip(shell * 1.25 - 0.25, 0, 1)[keep])
            lobe_t.append(np.full(keep.sum(), (k * 0.618) % 1.0))
        at, nor, depth, lt, puff = map(np.concatenate, (at, nor, depth, lobe_t, puff))
        n = len(at)
        h = (at[:, 2] - self.lo) / max(self.hi - self.lo, 1e-3)
        t = np.clip(h * 0.3 + puff * 0.62 + 0.02 + (lt - 0.5) * 0.2 + 0.16 * noise(at, 0.55, self.seed + 3) + rnd.normal(size=n) * 0.05, 0, 1)
        return at, nor, t, depth

    def fill(self, density, size, droop=0.0, casters=0.22):
        rnd = self.rnd
        at, nor, t, depth = self.points(density)
        n = len(at)
        a, b, c = self.colors
        col = np.where((t < 0.5)[:, None], a + (b - a) * (t * 2)[:, None], b + (c - b) * (t * 2 - 1)[:, None])
        rgba = np.concatenate([col, depth[:, None]], 1).astype(np.float32)
        face = unit(nor + rnd.normal(size=nor.shape) * 0.48)
        s = size * rnd.uniform(0.72, 1.25, n)
        spin = None
        if droop:
            spin = unit(np.stack([nor[:, 0] * 0.3, nor[:, 1] * 0.3, np.ones(n)], 1))
        cast = rnd.random(n) < casters
        thick, thin = Soup(), Soup()
        cards(thin, at[~cast], face[~cast], s[~cast], rgba[~cast], nor[~cast], rnd, spin=None if spin is None else spin[~cast])
        if cast.any():
            cards(thick, at[cast], face[cast], s[cast], rgba[cast], nor[cast], rnd, spin=None if spin is None else spin[cast])
        return thin, thick

    def core(self, k=0.8):
        """What throws the crown's shadow: the lobes, smooth and a little smaller."""
        s = Soup()
        for c, r in self.lobes:
            d = fib(90, self.rnd)
            bpy_ico(s, c, r * k)
        return s


_ICO = None


def ico(level=2):
    global _ICO
    if _ICO is None:
        _ICO = {}
    if level not in _ICO:
        import bmesh

        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1)
        v = np.array([p.co[:] for p in bm.verts])
        f = np.array([[q.index for q in p.verts] for p in bm.faces])
        bm.free()
        _ICO[level] = (v, f)
    return _ICO[level]


def bpy_ico(soup, c, r, level=2, col=(1, 1, 1)):
    v, f = ico(level)
    soup.add(v * r + c, f, col, n=unit(v / r))


BARK = (srgb(0x4A3038), srgb(0x8A5F4C))
BARK_CHERRY = (srgb(0x3B2532), srgb(0x75505A))
BARK_PALE = (srgb(0x5E4B4A), srgb(0xA98C72))

LOOKS = {
    # name: spray, colours (inner/low, mid, high)
    "green": ("broadleaf", (0x1F6B45, 0x4FA63C, 0xA8D94A)),
    "deep": ("broadleaf", (0x17584A, 0x2F8A4B, 0x7DC24B)),
    "teal": ("broadleaf", (0x12485A, 0x1F7A78, 0x55C2A0)),
    "cherry": ("blossom", (0xF08DB4, 0xFFBDD3, 0xFFEAF1)),
    "cherry-pale": ("blossom", (0xF5A6C6, 0xFFD6E3, 0xFFF8F9)),
    "maple": ("maple", (0x8E2032, 0xDB4A2A, 0xFFA23E)),
    "amber": ("maple", (0xA8461E, 0xEE8A2A, 0xFFD05A)),
    "gold": ("broadleaf", (0xA85A1E, 0xEDA62E, 0xFFE07A)),
}


def lobes_for(shape, height, spread, seed):
    rnd = np.random.default_rng(seed)
    out = []
    if shape == "cloud":  # a broad crown of heaped puffs (oak, cherry)
        base = height * 0.6
        n = 7
        for i in range(n):
            a = i * math.tau / n + rnd.uniform(-0.3, 0.3)
            d = spread * rnd.uniform(0.5, 0.72)
            r = spread * rnd.uniform(0.36, 0.5)
            out.append(((math.cos(a) * d, math.sin(a) * d, base + rnd.uniform(-0.08, 0.1) * height), (r, r, r * 0.68)))
        for i in range(4):
            a = i * math.tau / 4 + rnd.uniform(0, 1)
            d = spread * rnd.uniform(0.18, 0.36)
            r = spread * rnd.uniform(0.38, 0.5)
            out.append(((math.cos(a) * d, math.sin(a) * d, base + height * rnd.uniform(0.17, 0.25)), (r, r, r * 0.74)))
        r = spread * 0.42
        out.append(((rnd.uniform(-0.1, 0.1) * spread, 0, height - r * 0.72), (r, r, r * 0.72)))
    elif shape == "round":
        r = spread * 0.62
        out.append(((0, 0, height * 0.66), (r, r, height * 0.3)))
        for i in range(6):
            a = i * math.tau / 6 + rnd.uniform(-0.3, 0.3)
            q = spread * rnd.uniform(0.34, 0.45)
            out.append(((math.cos(a) * spread * 0.52, math.sin(a) * spread * 0.52, height * rnd.uniform(0.5, 0.78)), (q, q, q * 0.85)))
    elif shape == "oak":  # a giant: many heaped clouds on long level limbs, wider than it is high
        for ring, (n, d0, z, r0) in enumerate(((10, 0.72, 0.5, 0.27), (8, 0.5, 0.66, 0.3), (5, 0.26, 0.8, 0.3))):
            for i in range(n):
                a = (i + 0.5 * (ring % 2)) * math.tau / n + rnd.uniform(-0.2, 0.2)
                d = spread * d0 * rnd.uniform(0.86, 1.14)
                r = spread * r0 * rnd.uniform(0.82, 1.18)
                out.append(((math.cos(a) * d, math.sin(a) * d, height * (z + rnd.uniform(-0.06, 0.05))), (r, r, r * 0.66)))
        out.append(((0, 0, height * 0.9), (spread * 0.26, spread * 0.26, spread * 0.17)))
    elif shape == "umbrella":  # a tall bare trunk under flat clouds of needles
        for i in range(7):
            a = i * 2.4 + rnd.uniform(-0.3, 0.3)
            d = spread * (0.16 + 0.5 * (i % 3) / 2)
            r = spread * rnd.uniform(0.4, 0.54)
            out.append(((math.cos(a) * d, math.sin(a) * d, height * (0.8 + 0.17 * (1 - d / spread) + rnd.uniform(-0.03, 0.02))), (r, r, r * 0.42)))
        out.append(((spread * 0.5, -spread * 0.2, height * 0.6), (spread * 0.3, spread * 0.3, spread * 0.13)))
    elif shape == "parasol":  # the coast's own (#239): a leaning trunk, long bare limbs, a crown as flat as a table
        for i in range(12):
            a = i * 2.4 + rnd.uniform(-0.3, 0.3)
            d = spread * 0.8 * math.sqrt((i + 0.4) / 12)
            r = spread * rnd.uniform(0.26, 0.36)
            out.append(((math.cos(a) * d, math.sin(a) * d, height * (0.9 - 0.13 * (d / spread) + rnd.uniform(-0.035, 0.035))), (r, r, r * 0.4)))
        out.append(((spread * 0.62, -spread * 0.3, height * 0.66), (spread * 0.26, spread * 0.26, spread * 0.1)))
        out.append(((-spread * 0.6, spread * 0.36, height * 0.7), (spread * 0.24, spread * 0.24, spread * 0.09)))
    elif shape == "birch":  # slender, its leaves in loose separate clouds up the stem
        for i in range(8):
            t = i / 7
            a = i * 2.2 + rnd.uniform(-0.4, 0.4)
            d = spread * (0.62 - 0.6 * t) * rnd.uniform(0.7, 1.1)
            r = spread * (0.46 - 0.16 * t) * rnd.uniform(0.85, 1.15)
            out.append(((math.cos(a) * d, math.sin(a) * d, height * (0.44 + 0.51 * t)), (r, r, r * 0.8)))
    elif shape == "layers":  # flat clouds of leaf on bare limbs (cliff pines, bonsai maples)
        n = 5
        for i in range(n):
            t = i / (n - 1)
            a = i * 2.3 + rnd.uniform(-0.3, 0.3)
            d = spread * (0.62 - 0.55 * t)
            r = spread * (0.52 - 0.1 * t) * rnd.uniform(0.85, 1.1)
            out.append(((math.cos(a) * d, math.sin(a) * d, height * (0.5 + 0.46 * t)), (r, r, r * 0.36)))
    return out


def tree_parts(shape, height, spread, seed, lean=(0.0, 0.0), bark=BARK, trunk=0.34, moss=None, split=0.42, colors=(0, 0, 0), coarse=1.0, twigs=3):
    """Wood (soup) and crown of a tree. `coarse` < 1 thins the wood's rings and sides."""
    rnd = np.random.default_rng(seed * 7 + 1)
    k_ = lambda n, lo: max(lo, int(round(n * coarse)))
    lob = lobes_for(shape, height, spread, seed)
    lx, ly = lean
    lob = [((c[0] + lx * (c[2] / height), c[1] + ly * (c[2] / height), c[2]), r) for c, r in lob]
    wood = Soup()
    fork = np.array([lx * 0.35 + rnd.uniform(-0.2, 0.2), ly * 0.35, height * split * 0.8])
    n0 = k_(11, 4)
    trunk_pts = curve((0, 0, -0.3), fork, (rnd.uniform(-0.5, 0.5) * trunk * 3, rnd.uniform(-0.5, 0.5) * trunk * 3, height * split * 0.45), n0)
    tube(wood, trunk_pts, np.linspace(trunk * 1.15, trunk * 0.72, n0), bark, k_(14, 5), flare=0.95, lump=0.14, seed=seed, tip=False, moss=moss)
    order = sorted(range(len(lob)), key=lambda i: lob[i][0][2])
    n1 = k_(9, 3)
    for q, i in enumerate(order):
        c, r = np.array(lob[i][0]), np.array(lob[i][1])
        start = trunk_pts[-1] - np.array([0, 0, trunk * (0.2 + (q % 3) * 0.5)])
        end = c - np.array([0, 0, r[2] * 0.1])
        out = end - start
        path = curve(start, end, np.array([out[0] * 0.25, out[1] * 0.25, out[2] * 0.62 + 0.2]), n1)
        if n1 > 4:
            path[1:-1] += rnd.normal(size=(n1 - 2, 3)) * trunk * 0.22
        w = trunk * rnd.uniform(0.36, 0.52)
        tube(wood, path, np.linspace(w, w * 0.28, n1), bark, k_(8, 3), lump=0.1, seed=seed + i, tip=coarse > 0.6)
        for k in range(twigs):
            j = min(4 + k, n1 - 1)
            tip = c + unit(rnd.normal(size=3) + UP * 0.2) * r * 0.75
            tube(wood, curve(path[j], tip, (tip - path[j]) * 0.4 + UP * 0.25, 5), np.linspace(w * 0.4, w * 0.1, 5), bark, k_(5, 3), lump=0.0, seed=seed)
    return wood, Crown(lob, colors, seed)


def tree(name, look="green", shape="cloud", height=9.0, spread=4.5, seed=1, density=7.0, size=0.55, lean=(0.0, 0.0), bark=BARK, trunk=0.34, moss=None, hidden=True, split=0.42):
    """A whole tree as a collection to instance."""
    spray, colors = LOOKS[look]
    wood, crown = tree_parts(shape, height, spread, seed, lean, bark, trunk, moss, split, colors)
    thin, thick = crown.fill(density, size)
    coll = collection(name, hidden)
    place(wood.mesh(name + "-wood"), material_bark(), coll=coll)
    kit.no_shadow(place(thin.mesh(name + "-leaves"), material_leaves(spray), coll=coll))
    place(thick.mesh(name + "-leaves2"), material_leaves(spray), coll=coll)
    kit.shadow_only(place(crown.core().mesh(name + "-core"), material_bark(), coll=coll))
    coll["tris"] = wood.tris() + thin.tris() + thick.tris()
    return coll


def bush(name, look="green", radius=1.0, seed=1, density=16.0, size=0.26, hidden=True, squash=0.8):
    spray, colors = LOOKS[look]
    rnd = np.random.default_rng(seed)
    lob = [((0, 0, radius * 0.5), (radius * 0.72, radius * 0.72, radius * 0.66 * squash))]
    for i in range(5):
        a = i * math.tau / 5 + rnd.uniform(-0.4, 0.4)
        r = radius * rnd.uniform(0.36, 0.52)
        lob.append(((math.cos(a) * radius * 0.58, math.sin(a) * radius * 0.58, r * 0.62), (r, r, r * 0.86 * squash)))
    crown = Crown(lob, colors, seed)
    thin, thick = crown.fill(density, size)
    coll = collection(name, hidden)
    kit.no_shadow(place(thin.mesh(name + "-leaves"), material_leaves(spray), coll=coll))
    place(thick.mesh(name + "-leaves2"), material_leaves(spray), coll=coll)
    kit.shadow_only(place(crown.core(0.86).mesh(name + "-core"), material_bark(), coll=coll))
    return coll


def conifer(name, height=14.0, spread=3.4, seed=1, colors=(0x12323F, 0x1F5A5C, 0x4F9C86), snow=0.0, tiers=17, hidden=True, bark=BARK):
    """Boughs in whorls, each a drooping spray, with snow lying on top."""
    rnd = np.random.default_rng(seed)
    a0, a1, a2 = (np.array(srgb(c)) for c in colors)
    white, blue = np.array(srgb(0xFFFFFF)), np.array(srgb(0xBFD6F5))
    at, face, spin, size, col, nor = [], [], [], [], [], []
    wood = Soup()
    tube(wood, [(0, 0, -0.3), (0.05, 0, height * 0.5), (0, 0, height * 0.97)], [height * 0.024, height * 0.014, 0.03], bark, 9, flare=0.8, seed=seed)
    for t in range(tiers):
        u = t / (tiers - 1)
        z = height * (0.12 + 0.86 * u ** 0.92)
        reach = spread * (1 - u) ** 0.82 * rnd.uniform(0.9, 1.08) + 0.18
        n = max(5, int(15 * (1 - u) + 5))
        for b in range(n):
            a = b * math.tau / n + t * 0.7 + rnd.uniform(-0.16, 0.16)
            out = np.array([math.cos(a), math.sin(a), 0])
            tilt = rnd.uniform(0.28, 0.5) * (1 - u * 0.7)
            steps = max(1, int(round(reach / 1.05)))
            for k in range(steps):
                d = reach * (k + 0.62) / steps
                s = reach / steps * 0.72 + 0.12
                p = out * d + np.array([0, 0, z - d * tilt - 0.1 * d * d / max(reach, 0.1) + rnd.uniform(-0.05, 0.05)])
                way = unit(out + np.array([0, 0, -tilt]))
                f = unit(np.cross(np.cross(way, UP), way) + rnd.normal(size=3) * 0.12)
                out_n = unit(out * 0.75 + UP * 0.55 + rnd.normal(size=3) * 0.08)
                tone = np.clip(0.18 + 0.62 * (d / reach) + 0.25 * u + rnd.normal() * 0.07, 0, 1)
                c = a0 + (a1 - a0) * min(1, tone * 2) + (a2 - a1) * max(0, tone * 2 - 1)
                at.append(p); face.append(f); spin.append(way); size.append(s); nor.append(out_n)
                col.append([*c, 0.35 + 0.65 * d / reach])
                if snow > 0 and rnd.random() < snow:
                    w = white + (blue - white) * rnd.uniform(0, 0.5)
                    at.append(p + UP * 0.075 + way * 0.04); face.append(f); spin.append(way); size.append(s * rnd.uniform(0.8, 0.98)); nor.append(unit(out_n + UP * 0.6))
                    col.append([*w, 1.0])
    at, face, spin, size, col, nor = map(np.array, (at, face, spin, size, col, nor))
    leaf = Soup()
    cards(leaf, at, face, size, col.astype(np.float32), nor, rnd, spin=spin, stretch=1.05, bend=0.1)
    coll = collection(name, hidden)
    place(wood.mesh(name + "-wood"), material_bark(), coll=coll)
    kit.no_shadow(place(leaf.mesh(name + "-leaves"), material_leaves("pine"), coll=coll))
    core = Soup()
    m = 10
    ang = np.linspace(0, math.tau, m, endpoint=False)
    rings = [(height * (0.1 + 0.9 * q / 6), spread * 0.8 * (1 - q / 6) ** 0.85 + 0.02) for q in range(7)]
    v = np.concatenate([np.stack([np.cos(ang) * r, np.sin(ang) * r, np.full(m, z)], 1) for z, r in rings])
    k = np.arange(m)
    core.add(v, np.concatenate([np.stack([q * m + k, q * m + (k + 1) % m, (q + 1) * m + (k + 1) % m, (q + 1) * m + k], 1) for q in range(6)]), (1, 1, 1))
    kit.shadow_only(place(core.mesh(name + "-core"), material_bark(), coll=coll))
    return coll


_MATS = {}


def _cached(key, make):
    m = _MATS.get(key)
    try:
        if m is not None and m.name in bpy.data.materials:
            return m
    except ReferenceError:
        pass
    _MATS[key] = make()
    return _MATS[key]


def material_bark():
    return _cached("bark", lambda: kit.painted("bark", strokes=0.5, scale=1.6, rim=0.25, ao=0.7, ao_dist=2.0))


def material_leaves(spray):
    return _cached("leaf-" + spray, lambda: kit.leaves("leaf-" + spray, spray, through=0.55 if spray == "blossom" else 0.9, hue=0.05 if spray == "blossom" else 0.18))


# ---------------------------------------------------------------- ground cover


def grass_material():
    def build(g, out):
        c = g.attr("Col")
        root = g.attr("Col", "Alpha")
        col = kit.lit(g, c, edge=(0.08, 0.45), ao=0, cavity=g.lerp(0.62, 1.0, root), through=0.55, thin=root)
        # Wind silvers the tips in long soft bands.
        p = g.geo("Position")
        gust = g.noise(g.vec("MULTIPLY", p, (0.05, 0.16, 0.0)), 1.0, 2.0).step(0.54, 0.7)
        col = g.mix(col, g.mul(col, (1.28, 1.24, 1.12)), gust * (root ** 2.0) * 0.8)
        kit.surface(g, out, col)

    return _cached("grass", lambda: kit.material("grass", build))


def meadow(cam, look, height, color, *, near=0.6, far=70.0, fov=75.0, count=260000, tall=0.34, mask=None, seed=3, tip=(1.22, 1.18, 0.82), wind=(0.8, 0.35), wide=0.013):
    """Blades over a wedge before the camera, their number falling and width growing with distance.

    height(x, y) → z; color(x, y) → rgb of the ground there (blades start in it); mask(x, y) → 0–1 height."""
    rnd = np.random.default_rng(seed)
    cam, look = np.array(cam), np.array(look)
    yaw = math.atan2(look[1] - cam[1], look[0] - cam[0])
    d = near * (far / near) ** rnd.random(count) ** 0.86
    a = yaw + (rnd.random(count) - 0.5) * math.radians(fov)
    x, y = cam[0] + np.cos(a) * d, cam[1] + np.sin(a) * d
    m = np.ones(count) if mask is None else np.clip(mask(x, y), 0, 1)
    keep = m > 0.06
    x, y, d, m = x[keep], y[keep], d[keep], m[keep]
    n = len(x)
    p2 = np.stack([x, y], 1)
    z = height(x, y)
    clump = 0.5 + 0.5 * noise(p2, 0.9, seed) * 0.8 + 0.3 * noise(p2, 0.17, seed + 1)
    h = tall * m * (0.55 + 0.75 * np.clip(clump, 0, 1.2)) * rnd.uniform(0.65, 1.3, n)
    w = wide * (1 + d * 0.13) * rnd.uniform(0.75, 1.3, n)
    turn = rnd.uniform(0, math.tau, n)
    side = np.stack([np.cos(turn), np.sin(turn), np.zeros(n)], 1)
    gust = 0.55 + 0.5 * noise(p2, 0.12, seed + 7)
    lean = np.stack([wind[0] * gust + rnd.normal(size=n) * 0.42, wind[1] * gust + rnd.normal(size=n) * 0.42, np.zeros(n)], 1) * (h * 0.55)[:, None]
    base = np.stack([x, y, z - 0.03], 1)
    mid = base + lean * 0.32 + np.stack([np.zeros(n), np.zeros(n), h * 0.55], 1)
    top = base + lean + np.stack([np.zeros(n), np.zeros(n), h], 1)
    v = np.stack([base - side * w[:, None], base + side * w[:, None], mid - side * (w * 0.72)[:, None], mid + side * (w * 0.72)[:, None], top], 1).reshape(-1, 3)
    b = np.arange(n)[:, None] * 5
    c0 = color(x, y)
    hue = noise(p2, 0.33, seed + 4)[:, None]
    jit = (1 + rnd.normal(size=(n, 1)) * 0.08)
    c1 = c0 * np.array(tip) * jit * (1 + hue * np.array([0.14, 0.03, -0.12]))
    c0 = c0 * 0.9
    cm = c0 + (c1 - c0) * 0.5
    rgba = np.stack([np.concatenate([c, np.full((n, 1), k)], 1) for c, k in ((c0, 0), (c0, 0), (cm, 0.55), (cm, 0.55), (c1, 1))], 1).reshape(-1, 4)
    e = 0.4
    gx, gy = (height(x + e, y) - height(x - e, y)) / (2 * e), (height(x, y + e) - height(x, y - e)) / (2 * e)
    gn = unit(np.stack([-gx, -gy, np.ones(n)], 1) + side * 0.0 + rnd.normal(size=(n, 3)) * 0.05)
    s = Soup()
    s.add(v, np.concatenate([b + np.array([0, 1, 3]), b + np.array([0, 3, 2]), b + np.array([2, 3, 4])]), rgba, n=np.repeat(gn, 5, 0))
    ob = place(s.mesh("meadow"), grass_material())
    kit.no_shadow(ob)
    return ob


def flower_material():
    def build(g, out):
        r, half, seed, a = g.image(kit.os.path.join(kit.TEX, "spray_flowers.png"), g.uv(), "EXTEND")
        c = g.attr("Col")
        eye = seed.step(0.5, 0.9)
        base = g.mix(g.scale(c, 0.55 + r * 0.45 + (half - 0.5) * 0.18), srgb(0xFFC93C), eye)
        stem = g.attr("Col", "Alpha")  # 0 = stem
        base = g.mix(srgb(0x5E9E3C), base, stem)
        col = kit.lit(g, base, edge=(0.0, 0.3), ao=0, through=0.7)
        kit.surface(g, out, col, g.lerp(1.0, a.step(0.4, 0.55), stem))

    return _cached("flower", lambda: kit.material("flower", build, alpha=True))


def flowers(points, height, colors, size=0.07, tall=0.36, seed=5, kinds=(0, 1, 2, 3)):
    """Flower heads on stems at (n, 2) points."""
    rnd = np.random.default_rng(seed)
    n = len(points)
    x, y = points[:, 0], points[:, 1]
    z = height(x, y)
    h = tall * rnd.uniform(0.6, 1.25, n)
    lean = rnd.normal(size=(n, 2)) * 0.09
    base = np.stack([x, y, z - 0.03], 1)
    top = base + np.stack([lean[:, 0], lean[:, 1], h], 1)
    cols = np.array([srgb(c) for c in colors])[rnd.integers(0, len(colors), n)] * rnd.uniform(0.9, 1.08, (n, 1))
    face = unit(np.stack([rnd.normal(size=n) * 0.55, rnd.normal(size=n) * 0.55 - 0.25, np.ones(n)], 1))
    ref = unit(rnd.normal(size=(n, 3)))
    u = unit(np.cross(face, ref))
    w = np.cross(face, u)
    s = (size * rnd.uniform(0.7, 1.3, n))[:, None]
    q = rnd.choice(kinds, n)
    ox, oy = (q % 2) * 0.5, 0.5 - (q // 2) * 0.5
    soup = Soup()
    v = np.stack([top - u * s - w * s, top + u * s - w * s, top + u * s + w * s, top - u * s + w * s], 1).reshape(-1, 3)
    uv = np.stack([np.stack([ox + a * 0.5, oy + b * 0.5], 1) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))], 1).reshape(-1, 2)
    b = np.arange(n)[:, None] * 4
    up = np.repeat(unit(face * 0.4 + UP), 4, 0)
    soup.add(v, b + np.array([0, 1, 2, 3]), np.concatenate([np.repeat(cols, 4, 0), np.ones((n * 4, 1))], 1), uv, up)
    k = 0.004
    side = np.array([[k, 0, 0]])
    v = np.stack([base - side, base + side, top + side * 0.7, top - side * 0.7], 1).reshape(-1, 3)
    soup.add(v, b + np.array([0, 1, 2, 3]), np.zeros((n * 4, 4)), n=up)
    return kit.no_shadow(place(soup.mesh("flowers"), flower_material()))


def petals(points, colors, size=0.05, seed=9, flat=False, power=1.0):
    """Loose petals or leaves: lying (`flat`) or in the air."""
    rnd = np.random.default_rng(seed)
    n = len(points)
    face = unit(rnd.normal(size=(n, 3)) * (0.18 if flat else 1.0) + (UP if flat else 0))
    u = unit(np.cross(face, unit(rnd.normal(size=(n, 3)))))
    w = np.cross(face, u)
    s = (size * rnd.uniform(0.6, 1.3, n))[:, None]
    p = np.asarray(points)
    v = np.stack([p - u * s, p - u * s * 0.35 - w * s * 0.55 + face * s * 0.2, p + u * s * 0.75 - w * s * 0.4, p + u * s, p + u * s * 0.5 + w * s * 0.55 + face * s * 0.2, p - u * s * 0.4 + w * s * 0.5], 1).reshape(-1, 3)
    b = np.arange(n)[:, None] * 6
    cols = np.array([srgb(c) for c in colors])[rnd.integers(0, len(colors), n)] * power
    soup = Soup().add(v, b + np.arange(6), np.repeat(cols, 6, 0), n=np.repeat(unit(face * np.sign(face[:, 2:3] + 1e-6) + UP * 0.5), 6, 0))
    return kit.no_shadow(place(soup.mesh("petals"), _cached("petal", lambda: kit.material("petal", lambda g, o: kit.surface(g, o, kit.lit(g, g.attr("Col"), edge=(0.0, 0.3), ao=0, through=0.8))))))
