"""Rocks, cliffs, floating isles, mountains, terrain."""
import math

import numpy as np

import kit
from kit import Soup, fbm, noise, place, ridged, smooth, srgb
from plants import ico, unit

GREY = (srgb(0x6D7088), srgb(0xA6A4AE), srgb(0xE6DFD6))
WARM = (srgb(0x7A6470), srgb(0xB89C88), srgb(0xF1DDBE))
DARK = (srgb(0x33364E), srgb(0x5A5F7C), srgb(0x9A9FB8))
GRASS = srgb(0x74B83C)


def normals(v, f):
    """Area-weighted vertex normals of triangles or quads."""
    f3 = f if f.shape[1] == 3 else np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    fn = np.cross(v[f3[:, 1]] - v[f3[:, 0]], v[f3[:, 2]] - v[f3[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f3[:, k], fn)
    return unit(n)


def convexity(v, f, n, passes=2):
    """> 0 on edges, < 0 in creases, in units of the local edge length."""
    e = np.concatenate([f[:, [i, (i + 1) % f.shape[1]]] for i in range(f.shape[1])])
    e = np.concatenate([e, e[:, ::-1]])
    cnt = np.bincount(e[:, 0], minlength=len(v)).astype(np.float64)
    s = np.stack([np.bincount(e[:, 0], v[e[:, 1], k], len(v)) for k in range(3)], 1)
    ln = np.bincount(e[:, 0], np.linalg.norm(v[e[:, 1]] - v[e[:, 0]], axis=1), len(v)) / np.maximum(cnt, 1)
    c = ((v - s / np.maximum(cnt, 1)[:, None]) * n).sum(1) / np.maximum(ln, 1e-6)
    for _ in range(passes):
        c = 0.4 * c + 0.6 * np.bincount(e[:, 0], c[e[:, 1]], len(v)) / np.maximum(cnt, 1)
    return c


def paint(v, f, n, pal, seed=0, moss=GRASS, moss_at=0.62, soft=0.16, low=None, high=None, wear=6.0, beds=0.0):
    """Rock paint baked in the corners: cool creases, pale worn edges, moss lying on top."""
    lo, mid, hi = (np.array(c) for c in pal)
    c = convexity(v, f, n)
    size = np.ptp(v, 0).max()
    t = np.clip(0.46 + 0.24 * fbm(v / size * 5, 1.0, 4, seed) + n[:, 2] * 0.16 + np.clip(c * wear, -0.45, 0.42), 0, 1)
    if beds:
        t = np.clip(t + beds * np.sin(v[:, 2] / size * 42 + 3 * noise(v / size * 3, 1, seed + 2)), 0, 1)
    col = np.where((t < 0.5)[:, None], lo + (mid - lo) * (t * 2)[:, None], mid + (hi - mid) * (t * 2 - 1)[:, None])
    if moss is not None:
        m = smooth(n[:, 2] + 0.22 * fbm(v / size * 7, 1.0, 3, seed + 8), moss_at, moss_at + soft)[:, None]
        g = np.array(moss) * (0.86 + 0.3 * fbm(v / size * 9, 1.0, 2, seed + 4))[:, None]
        col = col * (1 - m) + g * m
    return col


def rock(soup, seed, size=(1, 1, 1), at=(0, 0, 0), turn=0.0, pal=GREY, level=5, planes=15, chisel=0.09, moss=GRASS, moss_at=0.62, rough=0.05):
    """A boulder hewn by planes with rounded arrises."""
    rnd = np.random.default_rng(seed)
    d, f = ico(level)
    pn = unit(rnd.normal(size=(planes, 3)) * np.array([1, 1, 0.8]))
    pd = rnd.uniform(0.62, 1.0, planes)
    k = d @ pn.T
    r = np.where(k > 0.05, pd / np.maximum(k, 0.05), 9.0)
    r = -chisel * np.log(np.exp(-np.minimum(r, 4) / chisel).sum(1))
    v = d * r[:, None]
    v = v * (1 + rough * fbm(d * 3.1 + seed, 1.0, 4, seed))[:, None]
    v = v * np.array(size)
    n = normals(v, f)
    v = v + n * (noise(v * np.array([1, 1, 3.5]), 2.0 / max(size), seed + 3) * rough * 0.5 * min(size))[:, None]
    n = normals(v, f)
    c = paint(v, f, n, pal, seed, moss, moss_at)
    ct, st = math.cos(turn), math.sin(turn)
    R = np.array([[ct, -st, 0], [st, ct, 0], [0, 0, 1]])
    soup.add(v @ R.T + np.array(at), f, c, n=n @ R.T)
    return soup


def grid_faces(nu, nv, wrap=False):
    u = np.arange(nu if wrap else nu - 1)
    q = np.arange(nv - 1)
    U, Q = np.meshgrid(u, q)
    U, Q = U.ravel(), Q.ravel()
    U2 = (U + 1) % nu
    return np.stack([Q * nu + U, Q * nu + U2, (Q + 1) * nu + U2, (Q + 1) * nu + U], 1)


def pillar(soup, seed, radius, height, at=(0, 0, 0), pal=WARM, nu=150, nv=110, taper=0.2, moss=GRASS, step=0.12, squash=1.0, dome=0.16, top_color=None):
    """A karst column: hewn round, broken into beds, rounded and green on top."""
    rnd = np.random.default_rng(seed)
    a = np.linspace(0, math.tau, nu, endpoint=False)
    # The side runs to t = 1, then the crown closes over it.
    side = int(nv * 0.76)
    t = np.concatenate([np.linspace(0, 1, side), np.ones(nv - side)])
    q = np.concatenate([np.zeros(side), np.linspace(0, 1, nv - side + 1)[1:]])
    A, T = np.meshgrid(a, t)
    Q = np.meshgrid(a, q)[1]
    d = np.stack([np.cos(A), np.sin(A)], -1)
    m = 9
    pn = rnd.uniform(0, math.tau, m) * 0 + np.linspace(0, math.tau, m, endpoint=False) + rnd.uniform(-0.25, 0.25, m)
    pd = rnd.uniform(0.8, 1.05, m)
    k = np.cos(A[..., None] - pn)
    r = np.where(k > 0.1, pd / np.maximum(k, 0.1), 9)
    r = -0.06 * np.log(np.exp(-np.minimum(r, 4) / 0.06).sum(-1))
    p3 = np.stack([d[..., 0] * 2.2, d[..., 1] * 2.2, T * height / radius * 0.7], -1)
    r = r * (1 + 0.12 * fbm(p3, 1.0, 5, seed))
    # Beds: shelves that step in as the column climbs, notched where they part.
    beds = T * 7 + 0.55 * noise(p3 * 0.6, 1.0, seed + 5)
    fr = beds - np.floor(beds)
    r = r * (1 - taper * T) * (1 - step * 0.45 * smooth(fr, 0.8, 1.0) * (1 - smooth(fr, 0.985, 1.0)) - step * 0.2 * (np.floor(beds) % 2))
    # Upright runnels worn by rain.
    r = r * (1 - 0.05 * ridged(np.stack([d[..., 0] * 5, d[..., 1] * 5, T * 0.8], -1), 1.0, 3, seed + 9))
    close = np.cos(Q * math.pi / 2) ** 0.75
    rr = r * radius * close
    z = T * height + np.sin(Q * math.pi / 2) * radius * dome + 0.05 * radius * fbm(p3 * 1.3, 1.0, 3, seed + 2) * (T > 0.99)
    v = np.stack([d[..., 0] * rr, d[..., 1] * rr * squash, z], -1).reshape(-1, 3)
    f = grid_faces(nu, nv, True)
    n = normals(v, f)
    n[-nu:] = (0, 0, 1)
    c = paint(v, f, n, pal, seed, moss, 0.52, 0.2, beds=0.1, wear=5)
    soup.add(v + np.array(at), f, c, n=n)
    return soup


def isle(soup, seed, radius, depth, at=(0, 0, 0), pal=DARK, nu=220, nv=120, hill=0.12, moss=GRASS, ground=None):
    """A floating island: a meadow on a hanging root of rock. Returns its top height function (local x, y → z)."""
    a = np.linspace(0, math.tau, nu, endpoint=False)
    top = nv // 3
    # q: 0 centre of the meadow → 1 its rim → 2 the lowest tip.
    q = np.concatenate([np.linspace(0, 1, top), 1 + np.linspace(0, 1, nv - top + 1)[1:] ** 1.15])
    A, Q = np.meshgrid(a, q)
    d = np.stack([np.cos(A), np.sin(A)], -1)
    edge = radius * (1 + 0.2 * fbm(d * 1.4, 1.0, 4, seed) + 0.05 * fbm(d * 7, 1.0, 2, seed + 1))
    up = np.minimum(Q, 1.0)
    dn = np.clip(Q - 1, 0, 1)

    def lawn(x, y):
        x, y = np.asarray(x, np.float64), np.asarray(y, np.float64)
        w = np.hypot(x, y) / radius
        p = np.stack([x, y], -1) / radius
        return radius * hill * ((1 - np.clip(w, 0, 1.2) ** 2) * 0.75 + 0.7 * fbm(p * 2.2, 1.0, 3, seed + 3) * (1 - smooth(w, 0.6, 1.0)))

    rr = edge * np.where(Q <= 1, up, (1 - dn) ** 0.72 * (1 + 0.1 * smooth(dn, 0, 0.08) * (1 - smooth(dn, 0.08, 0.3))))
    x, y = d[..., 0] * rr, d[..., 1] * rr
    zt = lawn(x, y) - radius * 0.05 * smooth(up, 0.93, 1.0)
    # Hanging fangs: the underside is a field of ridges that deepen inward.
    p = np.stack([x, y], -1) / radius
    fang = ridged(p * 2.3, 1.0, 4, seed + 11)
    prof = (1 - (1 - dn) ** 1.7)
    zb = -depth * prof * (0.62 + 0.62 * fang)
    terr = np.floor(zb / (depth * 0.085) + 0.6 * noise(p * 4, 1, seed + 4)) * depth * 0.085
    zb = zb * 0.55 + terr * 0.45
    z = np.where(Q <= 1, zt, zt + zb)
    v = np.stack([x, y, z], -1).reshape(-1, 3)
    f = grid_faces(nu, nv, True)[:, ::-1]
    n = normals(v, f)
    n[:nu] = (0, 0, 1)
    c = paint(v, f, n, pal, seed, None, beds=0.08, wear=5)
    g = np.array(moss if ground is None else (1, 1, 1))
    m = (smooth(n[:, 2] + 0.15 * noise(v / radius * 14, 1, seed), 0.35, 0.6) * (Q.ravel() <= 1.04))[:, None]
    gc = g * (0.92 + 0.2 * fbm(v / radius * 5, 1.0, 3, seed + 4))[:, None] if ground is None else ground(v[:, 0] + at[0], v[:, 1] + at[1])
    c = c * (1 - m) + gc * m
    soup.add(v + np.array(at), f, c, n=n)
    return lawn


def erode(h, cell, passes=60, talus=0.75, rate=0.3):
    """Thermal creep: cheap, gives fans and clean slopes."""
    for _ in range(passes):
        for ax in (0, 1):
            d = np.diff(h, axis=ax)
            m = np.sign(d) * np.maximum(np.abs(d) - talus * cell, 0) * rate
            pad = [(0, 0), (0, 0)]
            pad[ax] = (0, 1)
            h = h + np.pad(m, pad)
            pad[ax] = (1, 0)
            h = h - np.pad(m, pad)
    return h


def flow(h, passes=5):
    """Where water would gather (0–1): gullies for paint and cutting."""
    n = h.size
    order = np.argsort(h.ravel())[::-1]
    H, W = h.shape
    p = np.pad(h, 1, constant_values=1e9)
    nb = np.stack([p[1 + dy : H + 1 + dy, 1 + dx : W + 1 + dx] for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))])
    best = nb.argmin(0).ravel()
    off = np.array([-W, W, -1, 1, -W - 1, -W + 1, W - 1, W + 1])
    to = np.arange(n) + off[best]
    ok = nb.min(0).ravel() < h.ravel()
    acc = np.ones(n)
    for i in order:
        if ok[i]:
            acc[to[i]] += acc[i]
    a = np.log(acc.reshape(H, W))
    return a / a.max()


def range_(name, width, deep, height, at, seed=1, res=300, peaks=None, snow=0.45, pal=(srgb(0x4F6FA5), srgb(0x7F9FD0), srgb(0xB9CFEA)), white=srgb(0xFFFFFF), turn=0.0, tight=2.6, mat=None):
    """A far mountain range as a height field; `peaks`: (x, y, height, radius) in units of the field."""
    ny = max(40, int(res * deep / width))
    x = np.linspace(-0.5, 0.5, res)
    y = np.linspace(-0.5 * deep / width, 0.5 * deep / width, ny)
    X, Y = np.meshgrid(x, y)
    p = np.stack([X, Y], -1)
    warp = np.stack([fbm(p, 4, 3, seed + 40), fbm(p, 4, 3, seed + 41)], -1) * 0.045
    rg = ridged(p + warp, tight * 1.6, 7, seed)
    env = np.zeros_like(X) + 0.32
    for px, py, ph, pr in peaks or ((0, 0, 1, 0.3),):
        dd = np.hypot(X - px, Y - py * deep / width) / pr
        env = np.maximum(env, ph * np.exp(-(dd ** 1.15) * 1.5))
    fall = smooth(0.5 - np.abs(Y) * width / deep, 0.0, 0.22) * smooth(0.5 - np.abs(X), 0.0, 0.08)
    h = env * (0.4 + 0.95 * rg) * fall
    cell = 1 / res
    h = erode(h * height / width, cell, 26, 1.15)
    fl = flow(h)
    h = h - smooth(fl, 0.25, 0.8) * cell * 2.2
    h *= width
    v = np.stack([X * width, Y * width, h], -1).reshape(-1, 3)
    f = grid_faces(res, ny)
    n = normals(v, f)
    hh = v[:, 2] / height
    wob = 0.12 * fbm(v / width * 26, 1.0, 3, seed + 6)
    s = smooth(n[:, 2] * 0.85 + (hh - snow) * 1.1 + wob + (fl.ravel() - 0.35) * 0.45, 0.42, 0.62) * smooth(hh + wob, snow - 0.28, snow + 0.02)
    lo, mid, hi = (np.array(q) for q in pal)
    t = np.clip(0.45 + 0.4 * fbm(v / width * np.array([18, 18, 60]), 1.0, 4, seed + 8) + np.clip(convexity(v, f, n) * 2.5, -0.35, 0.35), 0, 1)
    c = np.where((t < 0.5)[:, None], lo + (mid - lo) * (t * 2)[:, None], mid + (hi - mid) * (t * 2 - 1)[:, None])
    c = c * (1 - s[:, None]) + np.array(white) * s[:, None]
    soup = Soup().add(v, f, c, n=n)
    return place(soup.mesh(name), mat or kit.painted(name, strokes=0.12, scale=width * 0.06, ao=0, rim=0, edge=(0.16, 0.34)), at, turn)


def land(name, x0, x1, y0, y1, height, color, res=400, mat=None, water=None, extra=None):
    """Terrain from height(x, y) and color(x, y, z, nz). Colour alpha = height over `water` (coded) for shores and caustics."""
    nx = res
    ny = max(2, int(res * (y1 - y0) / (x1 - x0)))
    X, Y = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
    z = height(X, Y)
    v = np.stack([X, Y, z], -1).reshape(-1, 3)
    f = grid_faces(nx, ny)
    n = normals(v, f)
    c = color(v[:, 0], v[:, 1], v[:, 2], n[:, 2])
    soup = Soup().add(v, f, c, n=n)
    return place(soup.mesh(name), mat or ground_material(water))


def ground_material(water=None, strokes=0.2):
    def build(g, out):
        broad, fine, beds, wash = g.triplanar(kit.os.path.join(kit.TEX, "strokes.png"), g.geo("Position"), 5.0)
        k = 1.0 + ((broad - 0.5) * 0.9 + (fine - 0.5) * 0.7 + (wash - 0.5) * 1.0) * strokes
        kit.surface(g, out, kit.lit(g, g.scale(g.attr("Col"), k), ao=0.55, ao_dist=2.5, edge=(0.12, 0.45)))

    return kit.material("ground", build)
