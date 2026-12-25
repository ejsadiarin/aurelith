"""The Drowned Bell, a concept picture (#161): blender -b -P bell_concept.py -- [--view wide|close] [--scale 0.5] [--samples 24] [--regrade] [--reuse]

A thing from the deep that grew round the great bell of a sunken temple. About
twelve metres out of the surf, looking to -y; the sea is z = 0, the beach
rises towards the camera. The moon stands behind it on the left.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import concept as K
import numpy as np
from concept import PI, Solids, curve, fbm, limb, link, put, ridged, rot, smooth, tube, unit
from kit import Sock, noise, srgb

VIEW = K.arg("view", "wide")
WITHOUT = (K.arg("without", "") or "").split(",")  # parts to leave out for a quick look
P = lambda *a: np.array(a, float)
faces = K.stone.grid_faces
WET = []  # (x, y, r): what breaks the surface, for the foam
K.fresh()

MOON = unit(P(0.0, 1.0, 0.37))
EYE_AT = None

# ---------------------------------------------------------------- what things are made of


def bronze():
    """Mask r: patina, g: bare edges, b: lime and wet black."""
    m, g, b, _ = K._mat("bronze")
    p = K._where(g)
    pat, bare, lime = g.rgb(g.attr("Mask"))
    tone = g.rgb(g.attr("Col"))[0]
    n1 = g.noise(p, 1.3, 7, 0.5, rough=0.65)
    n2 = g.noise(p, 11.0, 6, rough=0.65)
    n3 = g.noise(p, 46.0, 3, rough=0.6)
    pat = (pat + (n2 - 0.5) * 0.75 + (n1 - 0.5) * 0.5).step(0.46, 0.74)
    bare = (bare * 1.2 + (n2 - 0.5) * 0.8).step(0.42, 0.8)
    metal = g.scale(g.mix(srgb(0x3A2614), srgb(0x80572B), n1.step(0.3, 0.7)), tone)
    metal = g.mix(metal, srgb(0xB98A50), bare * 0.85)
    green = g.mix(srgb(0x25403A), srgb(0x7FA692), (n2 * 0.7 + n3 * 0.5 - 0.1).step(0.3, 0.75))
    col = g.mix(metal, g.scale(green, tone), pat * (1.0 - bare * 0.75))
    col = g.mix(col, srgb(0x080B0C), (lime * n1.step(0.3, 0.6)).sat() * 0.85)
    ao = K._ao(g, 0.35)
    col = g.scale(col, ao * 0.7 + 0.3)
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Metallic"], (1.0 - pat * 0.85).sat())
    g.put(b.inputs["Roughness"], (0.3 + pat * 0.32 + (n3 - 0.5) * 0.25 - bare * 0.06).sat())
    b.inputs["Coat Weight"].default_value = 0.12  # rain runs over it
    b.inputs["Coat Roughness"].default_value = 0.12
    K._bump(g, b, n2 * 0.5 + n3 * 0.3 + pat * n3 * 0.5, 0.45, 0.03)
    return m


def flesh_mat(name="flesh", dark=0x0B151C, mid=0x1D3743, pale=0x6C7F80, sss=0.12, k=1.0, wet=0.2):
    """Col r: tone. Mask r: pale underside, g: ridges, b: grooves."""
    m, g, b, _ = K._mat(name)
    p = K._where(g)
    pl, rid, gro = g.rgb(g.attr("Mask"))
    tone = g.rgb(g.attr("Col"))[0]
    n1 = g.noise(p, 0.8 * k, 6, 0.8, rough=0.6)
    n2 = g.noise(p, 7.0 * k, 6, 0.3, rough=0.65)
    sp = g.voronoi(p, 5.5 * k, "SMOOTH_F1")
    col = g.mix(srgb(dark), srgb(mid), (n1 * 0.7 + rid * 0.6 + n2 * 0.3 - 0.25).step(0.1, 0.8))
    col = g.mix(col, srgb(0x2F2B40), n1.step(0.52, 0.7) * 0.4)
    col = g.mix(col, srgb(0x4C6A6C), (sp.step(0.22, 0.1) * n1.step(0.5, 0.62) * 0.6).sat())
    col = g.mix(col, srgb(pale), (pl * (0.55 + n2 * 0.7)).sat())
    col = g.scale(col, tone * (1.0 - gro * 0.6))
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Roughness"], (wet + (n2 - 0.45) * 0.5).sat().max(0.07))
    b.inputs["Coat Weight"].default_value = 0.6
    b.inputs["Coat Roughness"].default_value = 0.2
    b.inputs["Subsurface Weight"].default_value = sss
    b.inputs["Subsurface Radius"].default_value = (0.05, 0.16, 0.2)
    b.inputs["Subsurface Scale"].default_value = 1.0
    wr = g.voronoi(p, 15.0 * k, "DISTANCE_TO_EDGE").step(0.0, 0.12)
    K._bump(g, b, n2 * 1.0 + wr * 0.22 + g.noise(p, 34.0 * k, 3) * 0.25, 0.55, 0.05)
    return m


def thin(name, color, bright, through=0.55, rough=0.18, veins=6.0):
    """A wet membrane: light comes through it, veins stay dark. Mask g: ribs."""
    m, g, b, out = K._mat(name)
    p = K._where(g)
    rib = g.rgb(g.attr("Mask"))[1]
    n = g.noise(p, veins, 6, 1.2, rough=0.6)
    v = g.voronoi(p, veins * 0.55, "DISTANCE_TO_EDGE").step(0.0, 0.06)
    col = g.scale(g.mul(g.mix(srgb(color), srgb(bright), n.step(0.3, 0.75)), g.attr("Col")), (0.45 + 0.55 * v) * (1.0 - rib * 0.7))
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Roughness"], rough)
    b.inputs["Coat Weight"].default_value = 0.5
    K._bump(g, b, n + (1.0 - v) * 0.3, 0.5, 0.04)
    tr = g.node("ShaderNodeBsdfTranslucent")
    g.put(tr.inputs[0], g.scale(col, 1.8))
    mx = g.node("ShaderNodeMixShader")
    mx.inputs[0].default_value = through
    g.l.new(b.outputs[0], mx.inputs[1])
    g.l.new(tr.outputs[0], mx.inputs[2])
    g.l.new(mx.outputs[0], out.inputs[0])
    return m


def water():
    """Mask r: foam, g: thin water the moon comes through, b: calm."""
    m, g, b, out = K._mat("sea")
    p = Sock(g, g._one("ShaderNodeNewGeometry").outputs["Position"])
    foam, lit, calm = g.rgb(g.attr("Mask"))
    x, y, z = g.xyz(p)
    q = g.join(x * 0.75, y, z)
    n1 = g.noise(q, 1.1, 7, 0.6, rough=0.62)
    n2 = g.noise(q, 6.0, 5, 0.4, rough=0.6)
    lace = g.voronoi(g.join(x + n1 * 0.9, y + n2 * 0.4, z), 2.6, "DISTANCE_TO_EDGE")
    lace2 = g.voronoi(g.join(x + n2 * 0.4, y + n1 * 0.5, z), 8.0, "DISTANCE_TO_EDGE")
    net = lace.step(0.16, 0.02) * 0.6 + lace2.step(0.12, 0.0) * 0.4
    f = (foam * 1.55 - 0.62 + net * 0.75 + (n2 - 0.5) * 0.7).step(0.12, 0.62) * foam.step(0.03, 0.2)
    deep = g.mix(srgb(0x04100F), srgb(0x2E8C86), lit)
    g.put(b.inputs["Base Color"], g.mix(deep, srgb(0xC3D3D4), f))
    g.put(b.inputs["Roughness"], (0.07 + f * 0.6).sat())
    b.inputs["IOR"].default_value = 1.33
    b.inputs["Subsurface Weight"].default_value = 0.0
    K._bump(g, b, (n1 * 1.3 + n2 * 0.35) * (1.0 - calm * 0.75) + f * 0.35 + f * n2 * 0.5, 0.6, 0.12)
    tr = g.node("ShaderNodeBsdfTranslucent")
    g.put(tr.inputs[0], g.mix(srgb(0x3FA79C), srgb(0xD0E0E0), f))
    mx = g.node("ShaderNodeMixShader")
    g.put(mx.inputs[0], (lit * 0.6 + f * 0.25).sat())
    g.l.new(b.outputs[0], mx.inputs[1])
    g.l.new(tr.outputs[0], mx.inputs[2])
    # The moon stands behind the wave: light that has gone through much water, more than two bounces would bring.
    em, ad = g.node("ShaderNodeEmission"), g.node("ShaderNodeAddShader")
    g.put(em.inputs[0], g.mix(srgb(0x2F8F88), srgb(0xA9D4CC), f * 0.5))
    g.put(em.inputs[1], lit * lit * (0.25 + n1 * 0.6) * 0.5)
    g.l.new(mx.outputs[0], ad.inputs[0])
    g.l.new(em.outputs[0], ad.inputs[1])
    g.l.new(ad.outputs[0], out.inputs[0])
    return m


def sand_mat():
    """Mask b: a film of water, r: foam left behind."""
    m, g, b, _ = K._mat("sand")
    p = Sock(g, g._one("ShaderNodeNewGeometry").outputs["Position"])
    foam, _g, film = g.rgb(g.attr("Mask"))
    n1 = g.noise(p, 0.7, 6, 0.4, rough=0.6)
    n2 = g.noise(p, 60.0, 3)
    n3 = g.noise(p, 7.0, 5, rough=0.6)
    cell = g.voronoi(p, 9.0, "DISTANCE_TO_EDGE").step(0.12, 0.0) * 0.6 + g.voronoi(p, 26.0, "DISTANCE_TO_EDGE").step(0.12, 0.0) * 0.4
    f = (foam * 1.5 - 0.6 + cell * 0.7 + (n3 - 0.5) * 0.8).step(0.15, 0.6) * foam.step(0.03, 0.2)
    col = g.scale(g.mix(srgb(0x2B2A27), srgb(0x4B463D), n1 * 0.7 + n2 * 0.3), 0.55)
    g.put(b.inputs["Base Color"], g.mix(col, srgb(0xB9C8C9), f))
    film = (film + (n1 - 0.5) * 0.9).step(0.25, 0.7)
    g.put(b.inputs["Roughness"], (g.lerp(0.42, 0.06, film) + f * 0.5).sat())
    b.inputs["Specular IOR Level"].default_value = 0.7
    K._bump(g, b, (n3 * 0.6 + n2 * 0.25) * (1.0 - film * 0.82) + f * 0.4, 0.5, 0.05)
    return m


def materials():
    global BRONZE, FLESH, ARMS, SUCK, WEB, KELP, SHELL, MUSSEL, IRON, ROPE, WOOD, TILE, ROCK, FAR, SEA, SAND, HORN
    BRONZE = bronze()
    FLESH = flesh_mat()
    ARMS = flesh_mat("tentacle", k=1.6)
    SUCK = flesh_mat("sucker", 0x4E5A5E, 0x7F8A88, 0xA9A99C, 0.3, 4.0, 0.22)
    WEB = thin("web", 0x141F27, 0x3A5358, 0.5)
    KELP = thin("kelp", 0x10170B, 0x3C4A1C, 0.3, 0.25, 9.0)
    SHELL = K.plain("barnacle", 0x8E8C80, 0.7)
    MUSSEL = K.plain("mussel", 0x141B2B, 0.22, Coat_Weight=0.5)
    IRON = K.steel("iron", 0x33353A, 0x4A2A18, (0.35, 0.6), scale=2.0, rust=0.75)
    ROPE = K.leather("rope", 0x4A4234, 2.0, 0.8)
    WOOD = K.wood("timber", 0x3A3129, 2.5)
    TILE = K.stone_mat("tile", 1.2, 0.75, moss=0x2E3A22, moss_amount=0.6)
    ROCK = K.stone_mat("rock", 2.5, 0.9, moss_amount=0.25, tint=(0.8, 0.9, 1.0))
    FAR = K.stone_mat("far", 8.0, 0.3, moss_amount=0.3)
    SEA, SAND = water(), sand_mat()
    HORN = K.plain("horn", 0x15181A, 0.25)


# ---------------------------------------------------------------- shapes


def crawl(p0, T, N, L, c0, c1, sa=0.35, sb=0.75, twist=0.0, k=240, end=0.02):
    """A tentacle's line: bent by c0 / (length still to go) at its root and by c1 at its tip, so the tip winds into a
    true spiral. N: the side it winds to. Returns points, tangents, N, length still to go (0..1)."""
    q = np.linspace(1, end ** (1 / 1.5), k) ** 1.5
    T, N = unit(T), np.asarray(N, float)
    N = unit(N - T * (N @ T))
    p = np.array(p0, float)
    out = []
    for i in range(k):
        out.append((p.copy(), T.copy(), N.copy()))
        if i == k - 1:
            break
        ds = (q[i] - q[i + 1]) * L
        s = 1 - q[i]
        c = c0 + (c1 - c0) * float(smooth(s, sa, sb))
        a = c / (q[i] * L) * ds
        T2 = unit(T * math.cos(a) + N * math.sin(a))
        N = unit(N * math.cos(a) - T * math.sin(a))
        p = p + (T + T2) * 0.5 * ds
        T = T2
        w = twist * ds / L
        N = unit(N * math.cos(w) + np.cross(T, N) * math.sin(w))
    a, b, c = (np.array(x) for x in zip(*out))
    return a, b, c, q


_CUP = None


def cup():
    """One sucker, looking up z."""
    global _CUP
    if _CUP is None:
        pr = [(0.02, 0.0), (0.4, 0.04), (0.58, 0.2), (0.7, 0.42), (0.88, 0.46), (1.0, 0.3), (1.02, 0.0), (0.9, -0.5)]
        n = 14
        a = np.linspace(0, math.tau, n, endpoint=False)
        v = np.array([(r * math.cos(t), r * math.sin(t), z) for r, z in pr for t in a])
        _CUP = v, faces(n, len(pr), True)
    return _CUP


def many(v, f, at, X, Y, Z, size, mat, name, col=None, mask=None):
    """Copies of one small mesh as one object. X, Y, Z: axes of each, size (n,) or (n,3)."""
    at, size = np.asarray(at, float), np.asarray(size, float)
    if not len(at):
        return None
    if size.ndim == 1:
        size = np.repeat(size[:, None], 3, 1)
    w = v[None] * size[:, None]
    w = at[:, None] + w[..., :1] * X[:, None] + w[..., 1:2] * Y[:, None] + w[..., 2:] * Z[:, None]
    F = (np.arange(len(at))[:, None, None] * len(v) + f[None]).reshape(-1, f.shape[1])
    c = np.ones((len(at), len(v), 3)) if col is None else np.broadcast_to(np.asarray(col)[:, None], (len(at), len(v), 3))
    return put(w.reshape(-1, 3), F, mat, name, col=c.reshape(-1, 3), mask=mask, sharp=None)


def frames(N, rnd):
    """Axes for things that stand on a surface with the normals N, turned at random."""
    a = unit(np.cross(N, rnd.normal(size=N.shape)))
    return a, np.cross(N, a), N


def tentacle(p0, T, N, L, r0, c0=-0.6, c1=5.0, sa=0.35, sb=0.75, twist=0.0, seed=0, suckers=True, mat=None, k=240, sides=40, tip=0.02, name="tentacle", wet=True):
    pts, T_, N_, q = crawl(p0, T, N, L, c0, c1, sa, sb, twist, k)
    r = r0 * (q ** 0.92 * 0.97 + 0.03 * q) + tip * 0.3
    s = (1 - q) * L
    r = r * (1 + 0.09 * fbm(np.stack([s * 0.8, s * 0 + seed, s * 0], -1), 1.0, 3, seed))
    B = np.cross(T_, N_)
    a = np.linspace(0, math.tau, sides, endpoint=False)
    A, R = np.meshgrid(a, r)
    # A tentacle is flat where its suckers sit and humped on its back.
    inner = np.cos(A)
    sec = 1 - 0.2 * smooth(inner, 0.45, 1.0) + 0.07 * smooth(-inner, 0.5, 1)
    wide = 1.08
    d = np.cos(A)[..., None] * N_[:, None] + (np.sin(A) * wide)[..., None] * B[:, None]
    q3 = np.stack([np.cos(A) * 1.3, np.sin(A) * 1.3, s[:, None] / np.maximum(R, 0.03) * 0.9 + seed * 9], -1)
    ring = ridged(np.stack([np.cos(A) * 0.5, np.sin(A) * 0.5, np.cumsum(np.gradient(s) / np.maximum(r, 0.02))[:, None] * 1.0 + A * 0 + seed * 5], -1), 1.25, 3, seed)
    lump = fbm(q3, 1.1, 4, seed + 3)
    back = 1 - smooth(inner, 0.1, 0.6)
    sec = sec * (1 + (0.13 * (ring - 0.45) + 0.09 * lump) * (0.3 + 0.7 * back))
    v = pts[:, None] + d * (R * sec)[..., None]
    v = np.concatenate([v.reshape(-1, 3), pts[-1:] + T_[-1:] * r[-1]])
    n = len(pts)
    i = np.arange(sides)
    end = np.stack([(n - 1) * sides + i, (n - 1) * sides + (i + 1) % sides, np.full(sides, n * sides)], 1)
    pale = smooth(inner, 0.15, 0.75) * 0.75
    mask = np.stack([pale, np.clip(ring, 0, 1) * back, np.clip(0.35 - ring, 0, 1) * 1.5 * back], -1).reshape(-1, 3)
    tone = (0.75 + 0.5 * (0.5 + lump)).reshape(-1, 1).repeat(3, 1)
    put(v, [faces(sides, n, True), end], mat or ARMS, name, col=np.concatenate([tone, tone[-1:]]), mask=np.concatenate([mask, mask[-1:]]), sharp=None)
    if suckers:
        at, ax, sz = [], [], []
        u, row = 0.05 * L, 0
        rnd = np.random.default_rng(seed)
        while u < s[-1]:
            g = lambda arr: np.array([np.interp(u, s, arr[:, j]) for j in range(3)])
            rr = float(np.interp(u, s, r))
            if rr < 0.018:
                break
            for sd in (-1, 1):
                w = sd * 0.44 + rnd.normal(0, 0.03)
                uu = u + (0.32 * rr if sd > 0 else 0)
                g = lambda arr: np.array([np.interp(uu, s, arr[:, j]) for j in range(3)])
                nn, bb = unit(g(N_)), unit(g(B))
                dd = unit(nn * math.cos(w) + bb * math.sin(w))
                at.append(g(pts) + (nn * math.cos(w) + bb * math.sin(w) * wide) * rr * (0.83 + 0.0 * w))
                ax.append(unit(dd))
                sz.append(rr * 0.33 * rnd.uniform(0.85, 1.12))
            u += rr * 0.74
        if at:
            v0, f0 = cup()
            Z = np.array(ax)
            X, Y, Z = frames(Z, rnd)
            many(v0, f0, at, X, Y, Z, sz, SUCK, "suckers", col=np.repeat(rnd.uniform(0.7, 1.15, (len(at), 1)), 3, 1))
    if wet:
        z = pts[:, 2]
        for j in np.nonzero(np.abs(z) < 0.35)[0][::3]:
            WET.append((pts[j, 0], pts[j, 1], r[j] + 0.25))
    return pts, N_, r


def rope(pts, r, mat=None, k=60, strands=3, seed=0):
    return tube(curve(*pts, k=k), r, mat or ROPE, 12, flutes=strands, twist=1.3 / r * 0.25, seed=seed, name="rope", tone=0.9)


def chain(pts, wire=0.07, length=0.42, mat=None, seed=0):
    """Links along a line, each a quarter turn from the last."""
    p = curve(*pts, k=400)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    pitch = length - 2.1 * wire
    n = int(L[-1] / pitch)
    s = (np.arange(n) + 0.5) * pitch
    at = np.stack([np.interp(s, L, p[:, i]) for i in range(3)], -1)
    T = unit(np.stack([np.interp(s + 0.05, L, p[:, i]) - np.interp(s - 0.05, L, p[:, i]) for i in range(3)], -1))
    up = unit(np.cross(T, P(0.3, 0.9, 0.31)))
    sd = np.cross(T, up)
    odd = (np.arange(n) % 2)[:, None]
    rnd = np.random.default_rng(seed)
    j = rnd.normal(0, 0.18, (n, 1))
    X = unit(np.where(odd, up, sd) + np.where(odd, sd, up) * j)
    Y = np.cross(T, X)
    m, c = 28, 10
    a = np.linspace(0, math.tau, m, endpoint=False)
    h, w = length / 2 - wire, length * 0.32
    line = np.stack([w * np.cos(a), np.sign(np.sin(a)) * (h - w) * smooth(np.abs(np.sin(a)), 0, 0.35) + w * np.sin(a)], -1)
    tg = unit(np.roll(line, -1, 0) - np.roll(line, 1, 0))
    nr = np.stack([tg[:, 1], -tg[:, 0]], -1)
    b = np.linspace(0, math.tau, c, endpoint=False)
    v = np.array([(line[i, 0] + nr[i, 0] * wire * math.cos(t), wire * math.sin(t), line[i, 1] + nr[i, 1] * wire * math.cos(t)) for i in range(m) for t in b])
    f = faces(c, m, True)
    last = np.stack([(m - 1) * c + np.arange(c), (m - 1) * c + (np.arange(c) + 1) % c, (np.arange(c) + 1) % c, np.arange(c)], 1)
    many(v, np.concatenate([f, last]), at, X, Y, T, np.ones(n), mat or IRON, "chain", col=np.repeat(rnd.uniform(0.6, 1.1, (n, 1)), 3, 1))
    return at


def web(A, B, scallop=0.25, billow=0.3, seed=0, nu=70, nv=90, holes=0.0, ribs=0, mat=None, tone=1.0, fray=0.05):
    """A membrane between two lines that run from its root out; its free edge hangs in a bow."""
    A, B = np.asarray(A, float), np.asarray(B, float)
    S, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    bow = scallop * 4 * S * (1 - S) + fray * fbm(np.stack([S * 6, S * 0, S * 0 + seed], -1), 1.6, 5, seed) * np.sqrt(np.clip(4 * S * (1 - S), 0, 1))
    if ribs:
        bow = bow + 0.045 * np.abs(np.sin(S * PI * (ribs + 1))) - 0.03
    t = V * (1 - np.clip(bow, 0, 0.9))
    at = lambda C: np.stack([np.interp(t, np.linspace(0, 1, len(C)), C[:, i]) for i in range(3)], -1)
    a, b = at(A), at(B)
    v = a * (1 - S)[..., None] + b * S[..., None]
    n = unit(np.cross(b - a + 1e-6, np.gradient(v, axis=0) + 1e-9))
    wr = fbm(np.stack([S * 5, V * 2.5, S * 0 + seed], -1), 1.0, 4, seed + 1)
    v = v + n * ((billow * np.sin(S * PI) * V + 0.3 * abs(billow) * wr * np.sin(S * PI)) * np.linalg.norm(b - a, axis=-1))[..., None] * 0.6
    rib = np.zeros_like(S)
    if ribs:
        rib = smooth(np.cos(S * PI * 2 * (ribs + 1) / 1.0) if False else np.abs(np.cos(S * PI * (ribs + 1))), 0.93, 1.0) * smooth(S, 0.02, 0.05) * smooth(1 - S, 0.02, 0.05)
        v = v - n * (rib * 0.05)[..., None]
    f = faces(nu, nv, False)
    if holes:
        h = fbm(np.stack([S * 4, V * 3, S * 0 + seed * 3], -1), 1.6, 5, seed + 5).ravel() + 0.35 * V.ravel() ** 4
        f = f[(h[f].mean(1) < 0.62 - holes)]
    c = np.repeat((tone * (0.7 + 0.6 * (0.5 + wr))).reshape(-1, 1), 3, 1)
    ob = put(v.reshape(-1, 3), f, mat or WEB, "web", col=c, mask=np.stack([S * 0, rib, S * 0], -1).reshape(-1, 3), sharp=None)
    return ob


def ribbon(p0, L, w, seed, wind=0.25, mat=None):
    """A blade of kelp that hangs, ruffled at both edges."""
    rnd = np.random.default_rng(seed)
    n, m = 60, 9
    s = np.linspace(0, 1, n)
    a = rnd.uniform(0, math.tau)
    sway = np.stack([wind * L * s ** 1.7 + 0.07 * L * np.sin(s * 7 + a) * s, 0.08 * L * np.sin(s * 5 + a * 2) * s, -L * s], -1)
    p = np.asarray(p0) + sway
    tw = a + 1.6 * np.sin(s * 3 + a)
    side = np.stack([np.cos(tw), np.sin(tw), 0 * tw], -1)
    nrm = np.stack([-np.sin(tw), np.cos(tw), 0 * tw], -1)
    ww = w * np.sin(np.clip(s * 0.93 + 0.07, 0, 1) * PI) ** 0.55
    u = np.linspace(-1, 1, m)
    v = p[:, None] + side[:, None] * (u[None, :, None] * ww[:, None, None]) + nrm[:, None] * ((np.abs(u)[None] ** 2) * ww[:, None] * 0.7 * np.sin(s * L * 15 + a)[:, None] * np.sign(u)[None])[..., None]
    return put(v.reshape(-1, 3), faces(m, n, False), mat or KELP, "kelp", col=np.full((n * m, 3), rnd.uniform(0.6, 1.3)), sharp=None)


def crust(at, N, size, seed, mussels=0.3):
    """Barnacles and mussels on points of a surface."""
    rnd = np.random.default_rng(seed)
    at, N, size = np.asarray(at, float), unit(np.asarray(N, float)), np.asarray(size, float)
    k = rnd.random(len(at)) < mussels
    n = 14
    a = np.linspace(0, math.tau, n, endpoint=False)
    pr = [(1.0, -0.2), (0.86, 0.3), (0.62, 0.78), (0.46, 0.95), (0.36, 0.9), (0.27, 0.35), (0.02, 0.2)]
    v = np.array([(r * (1 + (0.14 * math.cos(t * 6) if i < 4 else 0)) * math.cos(t), r * (1 + (0.14 * math.cos(t * 6) if i < 4 else 0)) * math.sin(t), z) for i, (r, z) in enumerate(pr) for t in a])
    X, Y, Z = frames(unit(N + rnd.normal(0, 0.22, N.shape)), rnd)
    many(v, faces(n, len(pr), True), at[~k], X[~k], Y[~k], Z[~k], size[~k][:, None] * np.stack([np.ones((~k).sum()), rnd.uniform(0.8, 1, (~k).sum()), rnd.uniform(0.7, 1.4, (~k).sum())], -1), SHELL, "barnacles", col=rnd.uniform(0.35, 1.1, ((~k).sum(), 1)) * P(1, 1, 0.94)[None])
    # Mussels: two valves, pointed where they hold on.
    t, u = np.meshgrid(np.linspace(0, 1, 12), np.linspace(0, math.tau, 13)[:-1])
    w = np.sin(np.clip(t * 0.94 + 0.03, 0, 1) ** 0.75 * PI) ** 0.7
    mv = np.stack([0.42 * w * np.cos(u), 0.27 * w * np.sign(np.sin(u)) * np.abs(np.sin(u)) ** 0.7, 2.0 * t - 0.15], -1)
    mv = mv.reshape(-1, 3)
    mf = np.array([(j * 12 + i, ((j + 1) % 12) * 12 + i, ((j + 1) % 12) * 12 + i + 1, j * 12 + i + 1) for j in range(12) for i in range(11)])
    many(mv, mf, at[k], X[k], Y[k], unit(Z[k] + rnd.normal(0, 0.45, Z[k].shape)), size[k] * 1.1, MUSSEL, "mussels", col=np.repeat(rnd.uniform(0.6, 1.8, (k.sum(), 1)), 3, 1))


def on_mesh(ob, count, seed, where=None, scale=0.5):
    """Points in clusters on a finished mesh: positions, normals."""
    me = ob.data
    v = np.empty(len(me.vertices) * 3)
    n = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    me.vertex_normals.foreach_get("vector", n)
    v, n = v.reshape(-1, 3), n.reshape(-1, 3)
    w = smooth(fbm(v + seed, scale, 3, seed), 0.12, 0.4)
    if where is not None:
        w = w * where(v, n)
    rnd = np.random.default_rng(seed)
    if w.sum() < 1e-6:
        return v[:0], n[:0]
    i = rnd.choice(len(v), count, p=w / w.sum())
    return v[i], n[i]


# ---------------------------------------------------------------- the bell

RB = rot(0, 0, -0.22) @ rot(0, 0.15, 0) @ rot(-0.36, 0, 0)
CB = P(-0.15, -1.15, 7.35)  # the middle of its mouth
bell_at = lambda *a: CB + RB @ P(*a)
RIM = 2.12
BELL_PROFILE = [(2.36, -0.04), (2.5, -0.02), (2.55, 0.1), (2.46, 0.3), (2.24, 0.6), (2.02, 1.05), (1.87, 1.8), (1.79, 2.6), (1.68, 3.2), (1.5, 3.68), (1.2, 4.02), (0.8, 4.22), (0.4, 4.3), (0.02, 4.32)]


def bell_shell():
    nu, nv = 1300, 900
    pr = curve(*[(r, 0, z) for r, z in BELL_PROFILE], k=1500)[:, [0, 2]]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    t = np.linspace(0, s[-1], nv)
    r, z = np.interp(t, s, pr[:, 0]), np.interp(t, s, pr[:, 1])
    a = np.linspace(-PI, PI, nu, endpoint=False)
    A, Z = np.meshgrid(a, z)
    R = np.meshgrid(a, r)[1]
    q = np.stack([np.sin(A) * R, -np.cos(A) * R, Z], -1)
    worn = np.clip(0.75 + 0.9 * fbm(q, 0.9, 4, 5), 0.2, 1)
    cord = lambda c, w, h: h * np.exp(-(((Z - c) / w) ** 4))
    h = cord(0.42, 0.035, 0.045) + cord(0.56, 0.06, 0.03) + cord(0.98, 0.05, 0.05) + cord(1.09, 0.025, 0.03)
    h += cord(2.12, 0.05, 0.05) + cord(2.24, 0.025, 0.03) + cord(3.2, 0.06, 0.055) + cord(3.34, 0.025, 0.03) + cord(3.72, 0.03, 0.03)
    # Four upright bands divide it.
    quad = ((A + PI / 4) % (PI / 2)) - PI / 4  # 0 in the middle of a panel's edge band
    sx = quad * R
    body = smooth(Z, 1.0, 1.08) * (1 - smooth(Z, 3.12, 3.2))
    for c in (-0.21, 0.21):
        h += 0.045 * np.exp(-(((sx - c) / 0.035) ** 4)) * body
    # Bosses: three rows in every upper field.
    fld = ((A) % (PI / 2)) * R  # metres from the last band
    wide = PI / 2 * R
    n = 5
    x0, x1 = 0.42, wide - 0.42
    cx = np.clip(np.round((fld - x0) / (x1 - x0) * (n - 1)), 0, n - 1)
    dx = fld - (x0 + cx * (x1 - x0) / (n - 1))
    cz = np.clip(np.round((Z - 2.44) / 0.28), 0, 2)
    dz = Z - (2.44 + cz * 0.28)
    d = np.hypot(dx, dz)
    lost = K.kit._hash((np.floor(A / (PI / 2)) * 17 + cx).astype(np.int64), cz.astype(np.int64), cx.astype(np.int64) * 0, 7) < 0.12
    boss = 0.15 * np.sqrt(np.clip(1 - (d / 0.095) ** 2, 0, 1)) ** 0.8 + 0.02 * np.exp(-(((d - 0.115) / 0.014) ** 2))
    h += np.where(lost, 0.02 * (d < 0.08), boss)
    # Waves in the lower belt, scale over scale.
    w = PI / 26 * 2 * 1.0
    best = np.zeros_like(Z)
    for row in range(4, -1, -1):
        zc = 0.56 + 0.105 * row
        aa = ((A + (row % 2) * w / 2) % w) - w / 2
        dd = np.hypot(aa * R, Z - zc)
        rr = w * 2.0 / 2
        inside = (dd < rr) & (Z > zc - 0.02)
        best = np.where(inside, 0.012 + 0.02 * (np.cos(dd / rr * PI * 6) > 0) * smooth(dd, 0, 0.03), best)
    h += best * worn * smooth(Z, 0.6, 0.66) * (1 - smooth(Z, 0.89, 0.93))
    # A lotus where the beam used to strike.
    for a0, sc in ((0.0, 1.0), (PI, 1.0)):
        x, y = (A - a0) * R, Z - 1.6
        x = np.where(np.abs(A - a0) > 1.5, 9, x)
        rr, th = np.hypot(x, y), np.arctan2(y, x)
        pet = np.abs(((th / math.tau * 12) % 1) - 0.5) * 2
        edge = 0.24 + 0.17 * (1 - pet ** 2.2)
        pet2 = np.abs(((th / math.tau * 12 + 0.5) % 1) - 0.5) * 2
        edge2 = 0.3 + 0.17 * (1 - pet2 ** 2.2)
        lot = 0.05 * (rr < edge) + 0.03 * ((rr < edge2) & (rr >= edge)) - 0.02 * (np.abs(rr - edge) < 0.012) + 0.04 * (rr < 0.17) * (0.4 + 0.6 * (np.cos(rr * 110) > 0))
        clear = smooth(rr, 0.55, 0.6)
        h = np.where(np.abs(y) < 0.5, h * clear, h) + lot * worn
    # A long text in the other fields, eaten by the sea.
    col_ = ((A % (PI / 2)) * R - 0.36) / 0.17
    cell_x, cell_y = np.floor(col_), np.floor((Z - 1.2) / 0.17)
    fx, fy = col_ - cell_x, (Z - 1.2) / 0.17 - cell_y
    stroke = np.zeros_like(Z)
    for i in range(6):
        hs = lambda k: K.kit._hash((cell_x + np.floor(A / (PI / 2)) * 40).astype(np.int64), cell_y.astype(np.int64), cell_x.astype(np.int64) * 0 + i, 31 + k)
        px, py, vert, ln = hs(0) * 0.6 + 0.2, hs(1) * 0.6 + 0.2, hs(2) > 0.5, 0.15 + 0.25 * hs(3)
        u, v_ = np.where(vert, fy - py, fx - px), np.where(vert, fx - px, fy - py)
        stroke = np.maximum(stroke, (np.abs(u) < ln) * (np.abs(v_) < 0.055))
    txt = (cell_x >= 0) & (col_ * 0.17 < wide - 0.72) & (Z > 1.2) & (Z < 2.04) & (np.abs(fx - 0.5) < 0.42) & (np.abs(fy - 0.5) < 0.44)
    away = np.minimum(np.abs(A), PI - np.abs(A)) * R
    h += 0.028 * stroke * txt * smooth(away, 0.6, 0.64) * smooth(fbm(q, 1.3, 3, 21), -0.15, 0.1)
    # Dents, pits, the crack.
    h = h * (0.55 + 0.45 * worn) + 0.09 * fbm(q, 0.55, 3, 8) - 0.05 * np.clip(ridged(q, 1.4, 3, 9) - 0.75, 0, 1) * 3 - 0.02 * smooth(fbm(q, 9.0, 3, 10), 0.25, 0.5)
    zz = z[:, None]
    path = 0.66 + 0.16 * noise(np.stack([zz * 1.1, zz * 0, zz * 0], -1), 1.0, 41) + 0.05 * noise(np.stack([zz * 7, zz * 0, zz * 0], -1), 1.0, 42) + 0.05 * zz
    dc = np.abs(A - path) * R
    cw = 0.075 * np.clip(1 - Z / 3.3, 0, 1) ** 0.6 * (1 + 0.6 * noise(q, 9.0, 43)) * (Z < 3.3)
    p2 = path + (0.42 * (zz - 1.3) + 0.06 * noise(np.stack([zz * 6, zz * 0, zz * 0], -1), 1.0, 45))
    dc2 = np.where((Z > 1.3) & (Z < 2.35), np.abs(A - p2) * R, 9)
    cw2 = 0.028 * np.clip((2.35 - Z), 0, 1)
    crack = np.minimum(dc - cw, dc2 - cw2)
    h -= 0.06 * np.exp(-np.clip(crack, 0, 9) / 0.03)
    # A piece has broken out of the rim beside it.
    bite = 0.42 * np.exp(-(((A - 0.86) / 0.17) ** 4)) * (0.8 + 0.5 * noise(np.stack([a * 9, a * 0, a * 0], -1), 1.0, 44))[None] + 0.12 * np.exp(-(((A + 1.15) / 0.12) ** 2)) + 0.03 * np.clip(noise(np.stack([a * 14, a * 0, a * 0], -1), 1.0, 46), 0, 1)[None]
    gone = (Z < bite) | (crack < 0)
    N_r = np.gradient(z, t), -np.gradient(r, t)  # outward normal in (r, z)
    nr, nz = N_r[0][:, None], N_r[1][:, None]
    norm = np.stack([np.sin(A) * nr, -np.cos(A) * nr, np.broadcast_to(nz, A.shape)], -1)
    out = q + norm * h[..., None]
    inn = q - norm * 0.2 + (0.02 * fbm(q, 2.0, 3, 50))[..., None] * norm
    f = faces(nu, nv, True)
    ok = ~gone.ravel()[f].any(1)
    M = nu * nv
    kf = f[ok]
    # Walls where the shell is open.
    e = np.concatenate([kf[:, [0, 1]], kf[:, [1, 2]], kf[:, [2, 3]], kf[:, [3, 0]]])
    key = np.sort(e, 1)
    _, idx, cnt = np.unique(key[:, 0].astype(np.int64) * M + key[:, 1], return_index=True, return_counts=True)
    b = e[idx[cnt == 1]]
    wall = np.stack([b[:, 1], b[:, 0], b[:, 0] + M, b[:, 1] + M], 1)
    # Where green gathers, where it is rubbed bare.
    def box(x, k):
        x = sum(np.roll(x, i, 1) for i in range(-k, k + 1)) / (2 * k + 1)
        pad = np.pad(x, ((k, k), (0, 0)), mode="edge")
        return sum(pad[k + i : k + i + nv] for i in range(-k, k + 1)) / (2 * k + 1)
    hollow = box(h, 7) - h
    streak = fbm(np.stack([np.sin(A) * 9, np.cos(A) * 9, Z * 0.55], -1), 1.6, 5, 61)
    run = np.zeros_like(Z)
    for c in (0.98, 2.12, 3.2):
        run = np.maximum(run, np.where(Z < c, np.exp(-(c - Z) / 0.5), 0))
    pat = np.clip(0.34 + hollow * 14 + 0.75 * streak * (0.5 + run) + 0.3 * run + 0.45 * fbm(q, 0.6, 4, 62), 0, 1)
    bare = np.clip(-hollow * 26, 0, 1) * smooth(fbm(q, 1.1, 3, 63), -0.35, 0.2) + np.exp(-np.clip(crack, 0, 9) / 0.012)
    foul = np.clip(smooth(streak, 0.12, 0.35) * run + np.exp(-Z / 0.25) * 0.5, 0, 1)
    mask = np.concatenate([np.stack([pat, np.clip(bare, 0, 1), foul], -1).reshape(-1, 3), np.stack([pat * 0.35, pat * 0, pat * 0 + 0.5], -1).reshape(-1, 3)])
    tone = np.concatenate([(0.85 + 0.4 * fbm(q, 0.8, 4, 64)).ravel(), np.full(M, 0.6)])[:, None].repeat(3, 1)
    ob = put(np.concatenate([out.reshape(-1, 3), inn.reshape(-1, 3)]), np.concatenate([kf, kf[:, ::-1] + M, wall]), BRONZE, "bell", CB, RB, col=tone, mask=mask, sharp=None)
    # Its crust: heavy at the rim, thinning upward in patches.
    rnd = np.random.default_rng(4)
    w = (np.exp(-Z / 0.24) * smooth(fbm(q, 1.1, 3, 70), -0.2, 0.25) + 0.05 * np.exp(-Z / 1.6) * smooth(fbm(q, 0.8, 3, 71), 0.1, 0.35)) * (~gone) * R
    i = rnd.choice(M, 1300, p=(w / w.sum()).ravel())
    crust(out.reshape(-1, 3)[i] @ RB.T + CB, norm.reshape(-1, 3)[i] @ RB.T, rnd.gamma(2.2, 0.0115, 1300) + 0.013, 5, 0.3)
    iz = np.nonzero(z < 0.06)[0]
    low = np.array([(2.38 * math.sin(x), -2.38 * math.cos(x), rnd.uniform(-0.06, 0.1)) for x in rnd.uniform(-PI, PI, 700)])
    crust(low @ RB.T + CB, np.repeat((RB @ P(0, 0, -1))[None], 700, 0) + low @ RB.T * 0.2, rnd.gamma(2.4, 0.012, 700) + 0.014, 6, 0.4)
    return ob


def bell_dress():
    """Its loop, what hangs from its rim."""
    rnd = np.random.default_rng(12)
    for sg in (-1, 1):
        a = np.linspace(0, PI, 40)
        pts = [bell_at(0.62 * math.cos(t) * (1 + 0.25 * math.sin(t * 2) ** 2), sg * 0.16 + 0.1 * sg * math.sin(t), 4.18 + 0.85 * math.sin(t) ** 0.8) for t in a]
        tube(pts, 0.13 + 0.05 * np.abs(np.sin(a * 6)), BRONZE, 18, rough=0.02, seed=3, tone=0.9)
    K.studs([bell_at(0, 0, 5.12)], 0.26, BRONZE, 0)
    for i in range(15):
        a = rnd.choice([rnd.uniform(-PI, PI), rnd.normal(-0.9, 0.35), rnd.normal(1.5, 0.4)])
        ribbon(bell_at(2.5 * math.sin(a), -2.5 * math.cos(a), rnd.uniform(0.0, 0.5)), rnd.uniform(0.9, 3.0) * (0.6 if abs(a) < 0.55 else 1), rnd.uniform(0.05, 0.13), 100 + i, 0.2)
    # Torn rope, once wound round the shoulder of the bell.
    a = np.linspace(-PI * 0.9, PI * 1.15, 90)
    tube([bell_at((1.62 + 0.09 * math.sin(t * 3)) * math.sin(t), -(1.62 + 0.09 * math.sin(t * 3)) * math.cos(t), 3.5 + 0.1 * math.sin(t * 2 + 1) + 0.03 * t) for t in a], 0.085, ROPE, 14, flutes=3, twist=9, tone=0.9)
    for i, (x, L) in enumerate(((-1.25, 3.4), (1.45, 3.0), (2.4, 2.6))):
        p = bell_at(2.5 * math.sin(x), -2.5 * math.cos(x), 0.2)
        q = bell_at(1.75 * math.sin(x), -1.75 * math.cos(x), 3.45)
        m = bell_at(2.1 * math.sin(x), -2.1 * math.cos(x), 1.9)
        rope([q, m, p, p + P(0.1 * L, 0, -L * 0.5), p + P(0.24 * L, 0.05, -L)], 0.05, seed=i)


# ---------------------------------------------------------------- the body

J = dict(
    shR=P(-2.05, 0.1, 6.55), elR=P(-5.1, 0.55, 6.75), haR=P(-6.35, -2.0, 10.55),
    shL=P(1.95, -0.1, 6.25), elL=P(5.35, -0.7, 5.5), haL=P(5.5, -5.9, 1.35),
)
EYE = bell_at(0.0, -0.62, 0.22)


def ring_loft(s, pts, rad, sides=22):
    pts = np.asarray(pts, float)
    T = unit(np.gradient(pts, axis=0))
    X = unit(np.cross(np.broadcast_to(P(0.21, 0.35, 0.91), T.shape), T))
    Y = np.cross(T, X)
    a = np.linspace(0, math.tau, sides, endpoint=False)
    s.loft([[tuple(p + (x * math.cos(t) + y * math.sin(t)) * r) for t in a] for p, x, y, r in zip(pts, X, Y, rad)])


ARM_R = curve(J["shR"] + P(1.2, 0.3, -0.2), J["shR"], P(-3.7, 0.5, 6.35), J["elR"], P(-6.0, -0.55, 8.4), J["haR"], k=60)
ARM_L = curve(J["shL"] + P(-1.2, 0.3, -0.2), J["shL"], P(3.7, -0.3, 6.15), J["elL"], P(5.75, -3.2, 3.7), J["haL"], k=60)
ARM_RAD = np.interp(np.linspace(0, 1, 60), [0, 0.2, 0.32, 0.46, 0.56, 0.6, 0.68, 0.78, 0.9, 1.0], [0.95, 0.98, 0.72, 0.6, 0.5, 0.56, 0.58, 0.5, 0.33, 0.27])


def flesh_look(v, n, seed, k=1.0):
    """Skin over sinew: strands along it, folds across it. Returns (height, ridge)."""
    warp = v + 0.35 * np.stack([fbm(v, 0.8 * k, 3, seed + i) for i in range(3)], -1)
    st = ridged(warp * (1.5, 1.5, 0.45), 0.9 * k, 4, seed)
    fo = ridged(warp * (0.5, 0.5, 1.9), 0.85 * k, 4, seed + 9)
    m = smooth(fbm(v, 0.5 * k, 3, seed + 5), -0.2, 0.25)
    return st * m + fo * (1 - m)


def body():
    s = Solids()
    s.limb(P(0.1, 0.7, -0.8), P(0.05, 0.75, 2.2), 2.5, 1.5)
    s.limb(P(0.05, 0.75, 2.2), P(0.0, 0.55, 4.0), 1.45, 1.75)
    s.ball(P(0, 0.35, 5.1), (2.05, 1.5, 1.75))
    s.ball(P(0.2, 1.3, 6.2), (2.1, 1.4, 1.5))  # the hunch
    s.limb(P(0, 0.2, 5.9), P(-0.1, -0.55, 7.4), 1.25, 0.95)
    for q, arm in (("R", ARM_R), ("L", ARM_L)):
        s.ball(J["sh" + q], (1.08, 0.98, 0.98))
        ring_loft(s, arm, ARM_RAD)
        s.ball(J["el" + q] + P(0, 0.12, 0.1), (0.5, 0.55, 0.5))
        # A row of fins stands on the forearm and shoulder.
    keep = {}

    def wear(v, n):
        h = flesh_look(v, n, 3)
        # Gills on both flanks, and the ribs under the skin.
        flank = smooth(np.abs(v[:, 0]), 0.9, 1.5) * smooth(v[:, 2], 3.2, 4.0) * (1 - smooth(v[:, 2], 5.6, 6.2)) * (np.abs(v[:, 0]) < 2.4)
        g = np.abs((((v[:, 2] + 0.35 * v[:, 1] + 0.12 * fbm(v, 1.0, 2, 4)) / 0.34) % 1) - 0.5) * 2
        d = 0.2 * (h - 0.45) + 0.06 * fbm(v, 2.6, 4, 8) + flank * (0.17 * g - 0.12)
        limbs = smooth(np.abs(v[:, 0]), 2.4, 3.2)
        return v + n * (d * (1 - 0.45 * limbs))[:, None]

    v, f = s.melt(1.0, 0.042, 420000, wear)
    n = K.stone.normals(v, f)
    h = flesh_look(v, n, 3)
    front = smooth(-n[:, 1], 0.2, 0.9) * (1 - smooth(np.abs(v[:, 0]), 0.6, 1.8)) * smooth(v[:, 2], 1, 3)
    mask = np.stack([0.4 * front + 0.25 * smooth(-n[:, 2], 0.3, 0.9), smooth(h, 0.45, 0.8), 1 - smooth(h, 0.15, 0.4)], -1)
    ob = put(v, f, FLESH, "body", col=np.repeat((0.8 + 0.4 * fbm(v, 0.7, 4, 6))[:, None], 3, 1), mask=mask, sharp=None)
    at, nn = on_mesh(ob, 1500, 31, lambda v, n: smooth(n[:, 2], -0.1, 0.5) * smooth(v[:, 2], 0.5, 2), 0.7)
    rnd = np.random.default_rng(3)
    crust(at, nn, rnd.gamma(2.4, 0.012, len(at)) + 0.013, 8, 0.2)
    for x in np.linspace(0, math.tau, 26):
        WET.append((0.1 + 2.6 * math.cos(x), 0.7 + 2.6 * math.sin(x), 0.9))
    return ob


def head():
    """What lives under the bell: one great eye in wet folds, lesser ones round it, feelers below."""
    s = Solids()
    s.ball(bell_at(0, 0.25, 0.75), (1.3, 1.2, 1.35))
    s.limb(bell_at(0, 0.2, 0.3), P(-0.1, -0.2, 6.2), 1.2, 1.0)
    s.ball(bell_at(0.75, -0.35, 0.05), (0.6, 0.55, 0.62))
    s.ball(bell_at(-0.8, -0.3, 0.15), (0.62, 0.55, 0.6))
    s.ball(bell_at(0.0, -0.45, -0.55), (0.75, 0.5, 0.42))
    L = lambda a, r, y: bell_at(r * math.cos(a), -0.62 + y, 0.22 + r * 0.8 * math.sin(a))
    n = 22
    for i in range(n):
        a, b = i / n * math.tau, (i + 1) / n * math.tau
        up = max(0.0, math.sin(a))
        s.limb(L(a, 0.72, -0.18 - 0.2 * up), L(b, 0.72, -0.18 - 0.2 * max(0.0, math.sin(b))), 0.17 + 0.09 * up, 0.17 + 0.09 * up)
        s.limb(L(a, 0.98, -0.02), L(b, 0.98, -0.02), 0.16, 0.16)
    for i in range(9):  # a heavy lid, slanting
        x0, x1 = -0.72 + 0.16 * i, -0.72 + 0.16 * (i + 1)
        lid = lambda x: bell_at(x, -0.62 - 0.52 * math.sqrt(max(0.0, 1 - (x / 0.8) ** 2)), 0.62 + 0.2 * x - 0.16 * x * x)
        s.limb(lid(x0), lid(x1), 0.17, 0.17)
    small = [(-0.95, -0.72, 0.52, 0.17), (0.88, -0.8, -0.1, 0.2), (1.1, -0.62, 0.32, 0.12), (-0.72, -0.86, -0.42, 0.13), (-1.2, -0.5, 0.1, 0.11), (0.45, -0.95, -0.62, 0.1), (0.62, -0.72, 0.92, 0.13)]
    for x, y, z, r in small:
        s.ball(bell_at(x, y + r * 0.7, z), (r * 1.45,) * 3)
    c = EYE

    def wear(v, n):
        w = (v - c) @ RB  # in the bell's axes
        r = np.hypot(w[:, 0], w[:, 2])
        a = np.arctan2(w[:, 2], w[:, 0])
        rad = ridged(np.stack([np.cos(a) * 3.2, np.sin(a) * 3.2, r * 0.7], -1), 1.0, 4, 6)
        ring = ridged(np.stack([r * 5 + 0.5 * fbm(v, 1.5, 3, 2), a * 0.3, a * 0], -1), 1.0, 2, 3)
        near = np.exp(-(((r - 0.95) / 0.5) ** 2))
        return v + n * (0.14 * (rad - 0.45) * (0.4 + near) + 0.05 * (ring - 0.5) * near + 0.05 * fbm(v, 3.5, 4, 7))[:, None]

    v, f = s.melt(1.0, 0.026, 260000, wear)
    n_ = K.stone.normals(v, f)
    h = flesh_look(v, n_, 12, 1.8)
    d = np.linalg.norm(v - c, axis=1)
    put(v, f, FLESH, "head", col=np.repeat((0.8 + 0.4 * fbm(v, 1.5, 4, 6))[:, None], 3, 1), mask=np.stack([0.5 * np.exp(-(((d - 0.8) / 0.25) ** 2)), smooth(h, 0.45, 0.8), 1 - smooth(h, 0.15, 0.4)], -1), sharp=None)
    aim = P(-6.0, -17.0, 1.5)
    eyeball(c, 0.66, aim)
    for i, (x, y, z, r) in enumerate(small):
        eyeball(bell_at(x, y + 0.02, z), r, aim + P(3 * math.sin(i * 2.3), 0, 3 * math.cos(i * 1.7)), 0.55, i + 2)
    rnd = np.random.default_rng(8)
    for i in range(24):
        x = -1.25 + 2.5 * (i + 0.5) / 24 + rnd.normal(0, 0.05)
        y = -0.95 + 0.42 * x * x + rnd.uniform(0, 0.4)
        L_ = rnd.uniform(1.2, 2.3) * (1.45 if abs(x) > 0.5 else 0.9)
        tentacle(bell_at(x, y + 0.3, -0.45 + 0.15 * abs(x)), RB @ P(0.25 * x, -0.5, -1), P(rnd.choice([-1, 1]), rnd.normal(0, 0.6), 0.15), L_, rnd.uniform(0.085, 0.16), rnd.uniform(-0.4, 0.1), rnd.uniform(3.2, 5.0), 0.45, 0.85, rnd.normal(0, 0.8), 200 + i, i % 2 == 0, FLESH, 130, 20, 0.01, "feeler", False)


def eyeball(c, r, aim, power=1.0, seed=1):
    g = unit(np.asarray(aim) - c)
    X = unit(np.cross(g, P(0.08, 0, 1)))
    Y = np.cross(X, g)
    na, nt = 220, 160
    th, a = np.meshgrid(np.linspace(0, PI, nt), np.linspace(0, math.tau, na, endpoint=False), indexing="ij")
    bulge = 1 + 0.07 * np.exp(-((th / 0.5) ** 4))
    v = c + r * bulge[..., None] * (np.cos(th)[..., None] * g + (np.sin(th) * np.cos(a))[..., None] * X + (np.sin(th) * np.sin(a))[..., None] * Y)
    x, y = np.sin(th) * np.cos(a), np.sin(th) * np.sin(a)
    fib = fbm(np.stack([np.cos(a) * 7, np.sin(a) * 7, th * 2.5 + seed], -1), 1.6, 5, seed)
    col = np.array(srgb(0xC9C7A4)) + (np.array(srgb(0xF6E9A6)) - np.array(srgb(0xC9C7A4))) * smooth(th, 0.75, 0.35)[..., None]
    col = col * (0.75 + 1.1 * np.clip(fib + 0.25, 0, 1) * (th < 0.72) + 0.25 * (th >= 0.72))[..., None]
    vein = np.clip(ridged(np.stack([np.cos(a) * 2.2, np.sin(a) * 2.2, th * 0.9 + seed], -1), 1.5, 4, seed + 2) - 0.55, 0, 1) * smooth(th, 0.75, 1.1)
    col = col * (1 - np.clip(vein * 2.4, 0, 0.8))[..., None]
    ring = np.exp(-(((th - 0.74 - 0.03 * fib) / 0.07) ** 2)) * 0.93  # the dark ring round the iris
    slit = 1 - smooth(np.abs(x) - 0.115 * np.clip(1 - (y / 0.52) ** 2, 0, 1) ** 0.8, -0.012, 0.018)
    slit = slit * (np.abs(y) < 0.52)
    halo = 1 + 0.9 * np.exp(-((np.abs(x) - 0.12) / 0.1) ** 2) * (np.abs(y) < 0.45)
    k = (1 - np.clip(ring + slit, 0, 1)) * halo * (1 - 0.75 * smooth(th, 0.85, 1.35))
    col = col * k[..., None] + 0.0015
    m = bpy.data.materials.get("eye%.2f" % power)
    if m is None:
        m, gr, b, _ = K._mat("eye%.2f" % power)
        cc = gr.attr("Col")
        gr.put(b.inputs["Base Color"], gr.scale(cc, 0.1))
        gr.put(b.inputs["Emission Color"], cc)
        b.inputs["Emission Strength"].default_value = 0.6 * power
        b.inputs["Roughness"].default_value = 0.08
        b.inputs["Coat Weight"].default_value = 1.0
        b.inputs["Coat Roughness"].default_value = 0.03
    put(v.reshape(-1, 3), faces(na, nt, True), m, "eye", col=col.reshape(-1, 3), sharp=None)


# ---------------------------------------------------------------- hands


def finger(base, T, bend, L, r, turn, seed, claw=True):
    """A finger of three long bones. turn: how far each joint bends toward `bend`."""
    T, B = unit(T), np.asarray(bend, float)
    pts, rad = [np.asarray(base, float)], [r]
    seg = [0.44, 0.32, 0.24]
    p = pts[0]
    line, rr = [], []
    for j, (g, a) in enumerate(zip(seg, turn)):
        B = unit(B - T * (B @ T))
        T, B = unit(T * math.cos(a) + B * math.sin(a)), unit(B * math.cos(a) - T * math.sin(a))
        for t in np.linspace(0, 1, 12, endpoint=False):
            line.append(p + T * (g * L * t))
            knuckle = 1 + 0.3 * math.exp(-((t / 0.13) ** 2)) + (0.3 * math.exp(-(((t - 1) / 0.13) ** 2)) if j < 2 else 0)
            rr.append(r * (1 - 0.24 * (j + t)) * knuckle)
        p = p + T * (g * L)
    line.append(p)
    rr.append(r * 0.3)
    line, rr = np.array(line), np.array(rr)
    sm = np.array([line[max(0, i - 1) : i + 2].mean(0) for i in range(len(line))])
    tube(sm, rr, FLESH, 18, rough=0.03, seed=seed, name="finger")
    if claw:
        B = unit(B - T * (B @ T))
        c = curve(p - T * 0.05, p + T * r * 1.8 + B * r * 0.35, p + T * r * 3.0 + B * r * 1.4, k=12)
        tube(c, np.linspace(r * 0.42, 0.004, 12), HORN, 10, flat=0.75, seed=seed)
    return sm


def hand(at, along, palm, side, L, turns, spread, seed, wide=0.42):
    """Palm and five fingers. along: from wrist to knuckles, palm: where the palm looks, side: toward the thumb."""
    along, palm, side = unit(along), unit(palm), unit(side)
    s = Solids()
    k = at + along * 0.85
    s.limb(at - along * 0.35, at + along * 0.1, 0.27, 0.3)
    for i in range(4):
        o = (i - 1.5) / 1.5
        s.limb(at + side * -o * 0.12, k - side * o * wide - palm * 0.06, 0.22, 0.17)
    s.limb(at + along * 0.1, at + along * 0.4 + side * 0.42, 0.2, 0.17)
    K.melted(s, 0.026, 40000, lambda v, n: v + n * (0.07 * (flesh_look(v, n, seed, 2.4) - 0.45))[:, None], FLESH, "palm", mask=lambda v, n: np.stack([smooth(n @ palm, 0.3, 0.9) * 0.5, smooth(flesh_look(v, n, seed, 2.4), 0.45, 0.8), v[:, 0] * 0], -1))
    lines = []
    for i in range(4):
        o = (i - 1.5) / 1.5
        d = along - side * o * spread + palm * 0.05
        lines.append(finger(k - side * o * wide - palm * 0.04, d, palm, L * (1.0, 1.12, 1.06, 0.85)[i], 0.155, turns[i], seed + i))
    th = finger(at + along * 0.4 + side * 0.44, unit(side * 0.8 + along * 0.6), unit(palm + along * 0.3), L * 0.72, 0.16, turns[4], seed + 7)
    for i, (a, b) in enumerate(zip([th] + lines[:-1], lines)):
        n = int(len(a) * 0.8)
        web(a[:n], b[:n], 0.42, 0.12, seed + i, 26, 40, 0, 0, None, 1.0, 0.03)
    return lines, th


def arms():
    # The left one is planted in the surf, fingers like roots.
    fw = unit(J["haL"] - ARM_L[-4])
    hand(J["haL"], unit(fw * 0.55 + P(-0.1, -0.75, -0.2)), P(0.05, 0.1, -1), P(-1, -0.1, 0), 2.7, [(-0.12, 0.42, 0.5), (-0.22, 0.45, 0.55), (-0.2, 0.42, 0.55), (-0.08, 0.4, 0.5), (0.1, 0.35, 0.4)], 0.62, 40)
    for x, y in ((4.0, -8.2), (4.9, -9.0), (5.9, -9.1), (6.9, -8.4), (3.6, -6.9), (5.4, -7.4)):
        WET.append((x, y, 0.55))
    # The right one is raised, and holds the anchor's chain.
    hand(J["haR"], P(-0.12, -0.35, 1), P(-0.15, -1, -0.1), P(1, -0.12, 0.05), 2.3, [(0.55, 1.15, 0.9), (0.7, 1.25, 0.95), (0.5, 1.05, 0.8), (0.12, 0.45, 0.5), (0.55, 0.7, 0.6)], 0.2, 60)
    g = J["haR"] + P(-0.05, -0.75, 0.95)
    chain([J["elR"] + P(-0.6, -0.9, 0.9), J["haR"] + P(0.55, 0.35, -1.7), J["haR"] + P(-0.55, -0.35, -1.0), J["haR"] + P(0.42, 0.1, -0.4), J["haR"] + P(0.5, -0.65, 0.35), g, g + P(-0.75, 0, -0.5), g + P(-0.75, 0, -1.8), g + P(-0.95, 0, -3.1)], 0.085, 0.48, seed=1)
    anchor(g + P(-0.98, 0, -3.15), rot(0.12, 0.16, 0.5))
    # Shackles and torn chains on the other arm.
    fr = limb(ARM_L[-8], J["haL"], (0, -1, 0))
    a = np.linspace(0, math.tau * 2.3, 40)
    chain([ARM_L[-9] + fr @ P(0.47 * math.cos(t), 0.47 * math.sin(t), -0.1 * t / 3) for t in a] + [ARM_L[-9] + P(0.7, -0.1, -1.2), ARM_L[-9] + P(0.9, 0.0, -2.6)], 0.07, 0.4, seed=2)
    # The mantle: web from arm to flank.
    flR = curve(P(-1.6, 0.6, 5.6), P(-1.75, 0.8, 4.0), P(-1.7, 0.9, 2.3), P(-2.6, 0.9, 0.3), k=40)
    web(ARM_R[14:52], flR, 0.52, 0.16, 3, 160, 150, 0.12, 5, tone=1.1, fray=0.12)
    flL = curve(P(1.6, 0.6, 5.4), P(1.7, 0.8, 3.8), P(1.8, 0.8, 2.0), P(2.9, 0.5, 0.0), k=40)
    web(ARM_L[14:50], flL, 0.5, -0.14, 5, 160, 150, 0.12, 5, fray=0.12)
    # Fins along the forearms.
    for arm, sg, sd in ((ARM_R, -1, 70), (ARM_L, 1, 80)):
        seg = arm[32:54]
        T = unit(np.gradient(seg, axis=0))
        out = unit(np.cross(T, P(0, -1, 0.0)) * sg * (1 if arm is ARM_R else 1) + P(0, 0.4, 0))
        if out[:, 0].mean() * sg < 0:
            out = -out
        tip = seg + out * (0.35 + 0.75 * np.sin(np.linspace(0.1, 3.0, 22)) ** 0.8)[:, None] - T * 0.5
        S, V = np.meshgrid(np.linspace(0, 1, 160), np.linspace(0, 1, 24))
        i = S * 21
        g = lambda C: np.stack([np.interp(i, np.arange(22), C[:, j]) for j in range(3)], -1)
        ray = np.abs(np.sin(S * PI * 11))
        v = g(seg) + (g(tip) - g(seg)) * (V * (1 - 0.3 * ray * 1.0))[..., None]
        put(v.reshape(-1, 3), faces(160, 24, False), WEB, "fin", mask=np.stack([S * 0, (1 - ray) ** 3, S * 0], -1).reshape(-1, 3), sharp=None)
    rnd = np.random.default_rng(5)
    for i in range(16):
        t = rnd.integers(18, 52)
        ribbon((ARM_R if i % 2 else ARM_L)[t] - P(0, 0.2, 0.25), rnd.uniform(0.8, 2.6), rnd.uniform(0.05, 0.12), 300 + i, 0.2)


def anchor(top, R):
    """A stocked ship's anchor, hung by its ring."""
    A = lambda *a: top + R @ P(*a)
    w = np.linspace(0, math.tau, 30)
    tube([A(0.3 * math.cos(t), 0, -0.25 + 0.3 * math.sin(t)) for t in w], 0.06, IRON, 12)
    tube([A(0, 0, -0.4), A(0, 0, -0.6), A(0, 0, -2.0), A(0, 0, -3.6), A(0, 0, -3.85)], [0.1, 0.15, 0.15, 0.22, 0.2], IRON, 10, rough=0.02, flat=0.75)
    # The stock, wood bound with iron.
    tube([A(0, y, -0.75) for y in np.linspace(-1.5, 1.5, 9)], [0.1, 0.13, 0.17, 0.2, 0.21, 0.2, 0.17, 0.13, 0.1], WOOD, 8, rough=0.03, tone=0.9)
    for y in (-1.1, -0.4, 0.4, 1.1):
        tube([A(0, y - 0.05, -0.75), A(0, y + 0.05, -0.75)], 0.215 - 0.04 * abs(y), IRON, 12)
    arm = curve(P(-1.75, 0, -2.35), P(-1.35, 0, -3.1), P(-0.6, 0, -3.65), P(0, 0, -3.85), P(0.6, 0, -3.65), P(1.35, 0, -3.1), P(1.75, 0, -2.35), k=40)
    u = np.abs(np.linspace(-1, 1, 40))
    tube([A(*p) for p in arm], 0.21 - 0.13 * u ** 1.5, IRON, 12, rough=0.03, flat=0.8)
    for sg in (-1, 1):  # flukes
        out = [(0, -0.55), (0.42, -0.12), (0.3, 0.32), (0, 0.72), (-0.3, 0.32), (-0.42, -0.12)]
        c, up = P(sg * 1.5, 0, -2.75), unit(P(sg * 0.45, 0, 0.9))
        nrm = unit(P(-sg * 0.9, 0, 0.45))
        v = [A(*(c + up * z + P(0, 1, 0) * x + nrm * (0.05 + 0.05 * k - 0.05 * abs(x)))) for k in (0, 1) for x, z in out]
        put(np.array(v), [np.arange(6)[None], np.arange(6)[::-1][None] + 6, np.array([(i, (i + 1) % 6, (i + 1) % 6 + 6, i + 6) for i in range(6)])[:, ::-1]], IRON, "fluke", sharp=30, fix=True)
    rnd = np.random.default_rng(9)
    for i in range(12):
        p = arm[rnd.integers(2, 38)] if i > 3 else P(0, rnd.uniform(-1.3, 1.3), -0.8)
        ribbon(A(*p), rnd.uniform(0.6, 1.9), rnd.uniform(0.05, 0.1), 500 + i, 0.2)
    q = arm[rnd.integers(0, 40, 260)] + rnd.normal(0, 0.12, (260, 3))
    crust(q @ R.T + top, unit(rnd.normal(size=(260, 3))), rnd.gamma(3, 0.014, 260) + 0.015, 10, 0.3)


# ---------------------------------------------------------------- tentacles


def tentacles():
    up = P(0, 0, 1)
    T = tentacle
    # Left, in front: rises high and winds in over itself.
    T((-3.0, -2.2, -1.2), P(-0.55, -0.5, 1), P(-1, 0.1, 0.2), 12.5, 0.62, -0.75, 5.2, 0.32, 0.62, 0.15, 1)
    T((3.6, 0.6, -1.4), P(0.75, 0.1, 1), P(1, 0, 0.1), 15.5, 0.72, -0.7, 5.0, 0.4, 0.68, -0.1, 2)
    # Low over the surf, its tip on the sand.
    T((0.7, -3.6, -1.0), P(-0.1, -0.75, 1), P(1, -0.15, -0.1), 8.6, 0.44, -0.55, 5.0, 0.34, 0.66, 0.15, 3)
    T((-1.7, -3.0, -1.0), P(-0.55, -0.7, 0.8), P(-0.8, -0.2, 0.5), 6.5, 0.34, -1.2, 5.2, 0.35, 0.7, 0.1, 4)
    T((2.6, -2.4, -1.0), P(0.35, -0.7, 1.1), P(0.9, -0.3, -0.1), 9.0, 0.42, -0.5, 5.4, 0.3, 0.65, -0.3, 5)
    # Further out: loops of the same arms coming up again.
    T((-7.4, -1.0, -1.2), P(-0.25, 0.2, 1), P(1, 0.1, 0), 9.0, 0.45, -0.7, 5.2, 0.35, 0.7, 0.2, 6)
    T((8.6, -2.6, -1.0), P(0.35, 0.0, 1), P(-1, -0.2, 0), 8.0, 0.4, -0.7, 5.2, 0.32, 0.66, -0.2, 7)
    T((10.5, 2.0, -1.2), P(-0.1, 0.0, 1), P(1, -0.2, 0), 10.0, 0.5, -0.8, 5.0, 0.35, 0.7, 0.2, 8)
    T((-3.8, 3.5, -1.0), P(-0.7, 0.4, 1), P(1, 0, 0), 11.0, 0.55, -0.8, 5.0, 0.38, 0.72, 0.1, 9)
    T((6.4, -4.4, -0.8), P(0.7, -0.6, 0.7), P(0.4, -0.3, 1), 6.0, 0.3, -1.4, 5.2, 0.35, 0.7, 0.0, 10)
    for i, (x, y, L, a) in enumerate(((-9.5, 3.0, 5.0, 0.2), (12.5, -2.0, 5.5, 2.8), (-5.4, -3.6, 4.2, 2.2), (4.6, -3.8, 4.0, 0.6), (7.4, 0.5, 7.0, 0.3))):
        T((x, y, -0.8), P(0.4 * math.cos(a + PI), 0.2, 1), P(math.cos(a), math.sin(a) * 0.4, 0), L, 0.05 * L, -0.8, 5.2, 0.35, 0.7, 0.2, 20 + i)


# ---------------------------------------------------------------- what it carries


def roof():
    """A corner of the temple's roof across its left shoulder."""
    R = rot(0, 0, 0.28) @ rot(0, 0.36, 0) @ rot(0.62, 0, 0)
    c = P(4.0, 1.7, 9.5)
    w, L = 3.0, 3.5
    A = lambda v: np.asarray(v) @ R.T + c

    def slope(x, q, sg):
        y = -sg * L * q * 0.86
        z = -L * (0.86 * q - 0.3 * q * q) + 0.75 * np.abs(x / w) ** 3 * q ** 1.5
        return np.stack([x, y, z], -1)

    for sg in (1, -1):
        nu, nv = 640, 300
        X, Q = np.meshgrid(np.linspace(-w, w, nu), np.linspace(0, 1, nv))
        cu, cq = (X + w) / 0.27, Q * L / 0.34
        barrel = np.sqrt(np.clip(1 - (((cu % 1) - 0.5) / 0.3) ** 2, 0, 1))
        step = 1 - (cq % 1)
        ih, iq = np.floor(cu).astype(np.int64), np.floor(cq).astype(np.int64)
        r1 = K.kit._hash(ih, iq, ih * 0, 5 + sg)
        ht = 0.1 * barrel - 0.045 * step + 0.03 * (r1 - 0.5) + 0.015 * noise(np.stack([X * 3, Q * 9, X * 0], -1), 1.0, 3)
        p = slope(X, Q, sg)
        n = unit(np.cross(np.gradient(p, axis=1), np.gradient(p, axis=0))) * -sg
        n = n * np.sign(n[..., 2:3] + 1e-9)
        lost = fbm(np.stack([ih * 0.27, iq * 0.34, ih * 0.0 + sg], -1), 0.75, 3, 9) + 0.35 * r1 + 0.5 * smooth(X, 1.4, 2.7) * smooth(Q, 0.3, 1)
        f = faces(nu, nv, False)
        gone = (lost > 0.5).ravel()
        t = np.array(srgb(0x2B383C)) * (0.55 + 0.9 * r1)[..., None]
        ob = put(A((p + n * ht[..., None]).reshape(-1, 3)), f[~gone[f].any(1)], TILE, "tiles", col=t.reshape(-1, 3), mask=np.stack([X * 0, X * 0, X * 0 + 0.6], -1).reshape(-1, 3), sharp=None)
        md = ob.modifiers.new("t", "SOLIDIFY")
        md.thickness = 0.05
        # Boards under the tiles, also torn.
        X, Q = np.meshgrid(np.linspace(-w * 0.98, w * 0.98, 160), np.linspace(0, 0.97, 90))
        b = fbm(np.stack([np.floor(X / 0.22) * 3.1, Q * 1.2, X * 0], -1), 1.0, 3, 15) + 0.35 * smooth(X, 1.2, 2.6)
        f = faces(160, 90, False)
        ob = put(A((slope(X, Q, sg) - P(0, 0, 0.16) - 0.04 * ((X / 0.22) % 1 > 0.9)[..., None] * P(0, 0, 1)).reshape(-1, 3)), f[~((b > 0.36).ravel()[f].any(1))], WOOD, "boards", uv=np.stack([X / 0.6, Q * L], -1).reshape(-1, 2), sharp=None)
        ob.modifiers.new("t", "SOLIDIFY").thickness = 0.06
        rnd = np.random.default_rng(6 + sg)
        for i, x in enumerate(np.linspace(-w + 0.12, w - 0.12, 13)):
            e = 1.09 if rnd.random() < 0.7 else rnd.uniform(0.6, 0.95)
            q = np.linspace(0, e, 14)
            tube(A(slope(np.full(14, x), q, sg) - P(0, 0, 0.29)), 0.085, WOOD, 4, seed=i, rough=0.01, tone=0.9)
        # Round ends of the tiles along the eave.
        xs = (np.arange(int(2 * w / 0.27)) + 0.5) * 0.27 - w
        e = slope(xs, np.full(len(xs), 1.0), sg) + P(0, 0, 0.04)
        for x, p_ in zip(xs, e):
            if fbm(P(x, sg, 0)[None], 0.9, 2, 3)[0] < 0.2 and x < 1.7:
                d = R @ unit(P(0, -sg, -0.35))
                tube([A(p_) - d * 0.05, A(p_) + d * 0.05], 0.1, TILE, 16, tone=0.28)
    # Ridge: stacked courses and a finial that curls up.
    x = np.linspace(-w - 0.25, w * 0.72, 40)
    lift = 0.5 * np.clip(np.abs(x) / w - 0.5, 0, 1) ** 2
    for k, (r, z) in enumerate(((0.2, 0.08), (0.16, 0.27), (0.13, 0.42))):
        tube(A(np.stack([x, x * 0, z + lift], -1)), r, TILE, 12, rough=0.02, seed=k, tone=0.22)
    tube(A(curve(P(-w - 0.2, 0, 0.4), P(-w - 0.5, 0, 0.75), P(-w - 0.45, 0, 1.25), P(-w - 0.1, 0, 1.45), P(-w - 0.02, 0, 1.2), k=30)), np.linspace(0.24, 0.05, 30), TILE, 12, flat=0.6, tone=0.25)
    # Broken beams beneath, sticking out.
    rnd = np.random.default_rng(3)
    for a, b, r in ((P(-2.9, 0.2, -1.0), P(3.6, 0.1, -0.85), 0.16), (P(-1.6, -2.7, -1.75), P(3.5, -2.4, -1.7), 0.13), (P(1.2, 1.0, 0.4), P(1.7, -1.6, -3.6), 0.15), (P(-0.9, 0.6, 0.0), P(-0.8, -1.2, -3.0), 0.15), (P(2.5, 0.4, -0.2), P(3.3, -0.6, -3.2), 0.12)):
        beam(A(a), A(b), r, rnd)


def beam(a, b, r, rnd):
    """A squared timber whose ends have splintered."""
    k = 24
    t = np.linspace(0, 1, k)
    p = a + (b - a) * t[:, None] + rnd.normal(0, 0.012, (k, 3))
    tube(p, np.full(k, r), WOOD, 4, rough=0.02, seed=int(rnd.integers(99)), tone=0.9)
    d = unit(b - a)
    for e, s in ((a, -1), (b, 1)):
        for i in range(5):
            o = rnd.normal(0, r * 0.45, 3)
            tube([e + o - d * s * 0.2, e + o * 1.1 + d * s * rnd.uniform(0.15, 0.6)], [r * 0.38, 0.006], WOOD, 4, seed=i)


def mast():
    a, b = P(0.9, 2.2, 5.2), P(3.7, 3.4, 14.6)
    d = unit(b - a)
    t = np.linspace(0, 1, 30)
    tube(a + (b - a) * t[:, None] + 0.1 * np.sin(t * 5)[:, None] * P(1, 0, 0), 0.24 - 0.1 * t, WOOD, 16, rough=0.02, tone=1.0)
    for i in range(6):
        o = np.random.default_rng(i).normal(0, 0.07, 3)
        tube([b + o - d * 0.3, b + o * 1.3 + d * (0.2 + 0.13 * i)], [0.05, 0.005], WOOD, 4, seed=i)
    for u in (0.62, 0.66, 0.9):
        tube([a + (b - a) * u, a + (b - a) * (u + 0.012)], 0.24, IRON, 16)
    # The yard, hanging at a slant, with what is left of the sail.
    c = a + (b - a) * 0.86
    y = unit(P(0.92, -0.12, -0.36))
    e0, e1 = c - y * 2.3, c + y * 2.6
    tube([e0, c, e1], [0.07, 0.12, 0.05], WOOD, 12, rough=0.01)
    img = K.banner("sail", 0x6E6A5C, 0x2A2F33, lambda x, y: 0 * x, 1.05, 700, seed=5, fade=0.5, torn=0.55, holes=0.95, border=False, sides=0.12)
    SAIL = K.cloth("sail", img, scale=2.5, through=0.55, rough=0.5)
    for (u0, u1, L, sd) in ((0.03, 0.47, 3.4, 1), (0.52, 0.97, 2.7, 2)):
        U, V = np.meshgrid(np.linspace(0, 1, 90), np.linspace(0, 1, 110))
        top = e0 + (e1 - e0) * (u0 + (u1 - u0) * U)[..., None]
        blow = 1.15 * V ** 1.5 + 0.13 * np.sin(U * 9 + V * 5 + sd) * V
        v = top + P(0, 0, -1) * (L * V * (1 - 0.18 * V))[..., None] + P(1, 0.12, 0.1) * blow[..., None] + P(0, 1, 0) * (0.28 * np.sin(U * 12 + 2 * V + sd) * V ** 0.6 + 0.1 * np.sin(V * 11 + U * 4))[..., None] + P(0, 0, -0.1) * np.abs(np.sin(U * PI * 5))[..., None] * (1 - V)[..., None]
        put(v.reshape(-1, 3), faces(90, 110, False), SAIL, "sail", uv=np.stack([U if sd == 1 else 1 - U, 1 - V], -1).reshape(-1, 2), sharp=None)
        for w in np.linspace(0.02, 0.98, 8):
            q = e0 + (e1 - e0) * (u0 + (u1 - u0) * w)
            s = np.linspace(0, math.tau, 12)
            X = unit(np.cross(y, P(0, 1, 0)))
            tube([q + (X * math.cos(k) + P(0, 1, 0) * math.sin(k)) * 0.14 for k in s], 0.018, ROPE, 6)
    # Rigging.
    top = a + (b - a) * 0.95
    for i, (to, sag) in enumerate(((e0, 0.1), (e1, 0.1), (P(-1.6, 1.4, 6.9), 0.7), (P(5.6, 1.2, 7.0), 0.5), (P(7.6, 3.0, 0.0), 0.8))):
        rope([top, (top + to) / 2 - P(-0.15, 0, sag), to], 0.03, seed=i)
    for i in range(5):
        q = e0 + (e1 - e0) * (0.12 + 0.2 * i)
        L = 1.2 + 0.7 * ((i * 7) % 4)
        rope([q, q + P(0.12 * L, 0, -0.5 * L), q + P(0.4 * L, 0.1, -L)], 0.022, seed=10 + i, k=30)


def chains():
    top = bell_at(0.1, 0.1, 4.95)
    chain([top, top + P(1.0, 0.5, -0.5), P(2.6, -0.4, 9.3), P(3.0, -1.15, 7.2), P(2.2, -1.35, 5.4), P(0.8, -1.55, 4.3), P(-0.7, -1.5, 4.15), P(-1.8, -1.15, 5.0), P(-2.6, 0.2, 5.7)], 0.1, 0.56, seed=3)
    chain([P(2.6, -0.75, 5.9), P(1.8, -1.3, 4.0), P(0.6, -1.45, 3.0), P(-0.6, -1.35, 2.9), P(-1.6, -0.9, 3.5)], 0.075, 0.42, seed=4)
    chain([P(-1.4, -1.0, 6.4), P(-1.55, -1.45, 5.3), P(-1.4, -1.5, 3.6), P(-1.2, -1.75, 2.0)], 0.075, 0.42, seed=5)
    rnd = np.random.default_rng(2)
    for i in range(18):
        x = rnd.uniform(-2.4, 2.6)
        ribbon(P(x, -1.35 + 0.2 * abs(x), rnd.uniform(4.0, 6.3)), rnd.uniform(1.0, 2.8), rnd.uniform(0.06, 0.13), 700 + i, 0.12)


# ---------------------------------------------------------------- sea and shore

CAM = P(-4.6, -26.0, 1.55)


def shore_line(x):
    return -14.6 + 0.16 * (x + 4) + 0.9 * np.sin(x * 0.21 + 1.0) + 0.35 * np.sin(x * 0.53)


def sand_z(x, y):
    d = shore_line(x) - y  # metres up the beach
    return np.where(d > 0, 0.055 * d - 0.0011 * d * d, 0.09 * d - 0.0 * d)


WAVES = [(24.0, 0.62, -0.18, 0.3), (15.0, 0.42, 0.22, 2.0), (9.5, 0.26, -0.42, 4.1), (6.2, 0.17, 0.5, 1.2), (4.1, 0.105, -0.1, 5.0), (2.6, 0.06, 0.75, 3.3), (1.7, 0.036, -0.7, 0.4)]


def swell(x, y, amp):
    """Trochoidal waves running to the beach: displaced (x, y, z) and how sharp the crest is."""
    X, Y, Z, C = x.copy(), y.copy(), np.zeros_like(x), np.zeros_like(x)
    group = 0.75 + 0.5 * fbm(np.stack([x, y, x * 0], -1), 0.03, 2, 3)
    for lam, a, th, ph in WAVES:
        k = math.tau / lam
        dx, dy = math.sin(th), -math.cos(th)
        A = a * amp * group
        q = k * (x * dx + y * dy) + ph
        c, s = np.cos(q), np.sin(q)
        X -= 0.95 * A * dx * s
        Y -= 0.95 * A * dy * s
        Z += A * c
        C += k * A * c
    return X, Y, Z, C


def sea():
    nu, nv = 1500, 1300
    th = np.linspace(-0.95, 0.95, nu)
    d = 8.0 * np.exp(np.linspace(0, math.log(900 / 8.0), nv) ** 1.0)
    TH, D = np.meshgrid(th, d)
    x, y = CAM[0] + D * np.sin(TH), CAM[1] + D * np.cos(TH)
    off = y - shore_line(x)
    amp = smooth(off, 0.5, 14) * 0.75 + smooth(off, 12, 50) * 0.6
    # Round the creature the water is torn up rather than swelling.
    X, Y, Z, C = swell(x, y, amp)
    p = np.stack([X, Y, X * 0], -1)
    near = D < 90
    chop = np.zeros_like(X)
    chop[near] = fbm(p[near] * (0.7, 1, 1), 0.7, 5, 12)
    Z = Z + 0.16 * chop * smooth(off, 0.5, 8)
    # Foam: on crests, trailing behind them, and round everything that stands in the water.
    fo = smooth(C + 0.35 * chop, 0.42, 0.95) * smooth(off, 2, 9)
    big = fbm(p, 0.11, 4, 14)
    fo = np.maximum(fo, smooth(big + 0.2 * chop, 0.02, 0.4) * 0.5 * (1 - smooth(D, 60, 200)))
    ring = np.zeros_like(X)
    hump = np.zeros_like(X)
    zone = (np.abs(X) < 18) & (Y > -14) & (Y < 12)
    px, py = X[zone], Y[zone]
    acc, hp = np.zeros_like(px), np.zeros_like(px)
    for wx, wy, r in WET:
        e = np.hypot((px - wx) * 0.9, py - wy)
        acc = np.maximum(acc, np.exp(-np.clip(e - r, 0, None) / 0.75))
        hp = np.maximum(hp, np.exp(-(((e - r - 0.12) / 0.28) ** 2)))
    ring[zone], hump[zone] = acc, hp
    fo = np.maximum(fo, ring * 1.05)
    Z = Z + 0.2 * hump * (0.7 + chop) + 0.12 * ring * chop
    # Surge: old foam all over the shallows, its front lapping up the sand.
    sh = 1 - smooth(off, 2, 11)
    fo = np.maximum(fo, sh * (0.52 + 0.55 * chop + 0.35 * big))
    depth = Z - sand_z(X, Y)
    front = np.exp(-np.clip(depth, 0, 9) / 0.035)
    fo = np.maximum(fo, front * 0.95 * (off < 6))
    Z = Z + 0.035 * front * (off < 6)
    thin_ = smooth(C, 0.3, 0.9) * smooth(off, 6, 14) * 0.45
    put(np.stack([X, Y, Z], -1).reshape(-1, 3), faces(nu, nv, False), SEA, "sea", mask=np.stack([np.clip(fo, 0, 1), thin_, sh * 0.8], -1).reshape(-1, 3), sharp=None)


def sand():
    nu, nv = 1100, 900
    th = np.linspace(-1.0, 1.0, nu)
    d = 0.6 * np.exp(np.linspace(0, math.log(60), nv))
    TH, D = np.meshgrid(th, d)
    x, y = CAM[0] + D * np.sin(TH), CAM[1] + D * np.cos(TH)
    z = sand_z(x, y)
    up = shore_line(x) - y
    p = np.stack([x, y, x * 0], -1)
    n = fbm(p, 0.35, 4, 5)
    rip = np.abs(np.sin((y + 0.5 * n + 0.15 * x) * 9)) * smooth(fbm(p, 0.25, 3, 8), 0.0, 0.35)
    hr = 0.05 * n + 0.012 * rip * smooth(up, 1, 4)
    foam = np.zeros_like(x)
    for k, (o, w) in enumerate(((0.7, 0.16), (2.1, 0.1), (3.9, 0.14), (6.3, 0.09))):  # lines the last waves left
        ln = up - o - 1.1 * noise(np.stack([x * 0.35, x * 0 + k * 7, x * 0], -1), 1.0, 20 + k) - 0.4 * noise(np.stack([x * 1.3, x * 0 + k * 7, x * 0], -1), 1.0, 24 + k)
        foam = np.maximum(foam, np.exp(-((ln / w) ** 2)) * (0.6 - 0.1 * k) * smooth(noise(np.stack([x * 0.9, y * 0.9, x * 0 + k], -1), 1.0, 40 + k), -0.2, 0.5) + 0.5 * np.exp(-np.clip(ln, 0, 9) / 0.01) * 0)
        foam = np.maximum(foam, (ln < 0) * np.exp(ln / 0.7) * 0.5 * (0.6 + fbm(p, 1.5, 3, 30 + k)))
    # The hero's steps down the beach.
    dent = np.zeros_like(x)
    for i in range(9):
        fx, fy = HERO[0] + 0.13 * (-1) ** i - 0.1 * i, HERO[1] - 0.75 * i
        e = np.hypot((x - fx) / 0.11, (y - fy) / 0.2)
        dent = np.maximum(dent, np.exp(-(e ** 4)))
        hr = hr + 0.02 * np.exp(-(((e - 1.25) / 0.3) ** 2))
    hr = hr - 0.06 * dent
    film = np.clip(0.95 - 0.055 * up + 0.5 * n + dent, 0, 1)
    put(np.stack([x, y, z + hr], -1).reshape(-1, 3), faces(nu, nv, False), SAND, "sand", mask=np.stack([np.clip(foam, 0, 1), x * 0, film], -1).reshape(-1, 3), sharp=None)


# A wave's section through its life: swell, curl. (toward the beach, up)
_SWELL = P(*[(-7, -0.5), (-4, 0.15), (-2.4, 0.9), (-1.2, 1.65), (-0.3, 2.05), (0.3, 2.1), (0.8, 1.85), (1.1, 1.6), (1.35, 1.35), (1.55, 1.1), (1.75, 0.85), (1.95, 0.6), (2.3, 0.3), (3.4, 0.0), (6, -0.5)])
_CURL = P(*[(-7, -0.5), (-4.2, 0.4), (-2.4, 1.6), (-1.0, 2.6), (0.1, 3.0), (1.1, 2.95), (2.05, 2.45), (2.5, 1.75), (2.2, 2.1), (1.5, 2.4), (0.75, 2.3), (0.15, 1.65), (0.2, 0.75), (1.4, 0.12), (6, -0.5)])
_FALL = P(*[(-7, -0.5), (-4.2, 0.4), (-2.4, 1.4), (-1.0, 2.25), (0.2, 2.6), (1.4, 2.45), (2.7, 1.6), (3.3, 0.35), (2.9, 1.0), (2.1, 1.7), (1.2, 1.85), (0.5, 1.3), (0.55, 0.6), (1.9, 0.1), (6, -0.5)])


def breaker(x0=-26.0, x1=-2.6, y0=-4.6):
    """The wave that breaks beside it: swelling on the left, curling, then falling to pieces where it meets the body."""
    nu, nv = 1100, 330
    u = np.linspace(0, 1, nu)
    ph = np.interp(u, [0, 0.22, 0.55, 0.8, 1.0], [0.15, 0.55, 1.0, 1.5, 2.0]) + 0.16 * noise(np.stack([u * 7, u * 0, u * 0], -1), 1.0, 3)
    size = np.interp(u, [0, 0.3, 0.62, 0.8, 0.92, 1.0], [0.7, 0.85, 1.0, 0.8, 0.45, 0.12]) * (1 + 0.1 * noise(np.stack([u * 9, u * 0, u * 0], -1), 1.0, 6))
    t = np.linspace(0, 1, nv)
    sec = [np.array(curve(*[(a, 0, b) for a, b in s.reshape(-1, 2)], k=nv))[:, [0, 2]] for s in (_SWELL, _CURL, _FALL)]
    ph = np.clip(ph, 0, 2)[None, :, None]
    g = np.where(ph < 1, sec[0][:, None] * (1 - ph) + sec[1][:, None] * ph, sec[1][:, None] * (2 - ph) + sec[2][:, None] * (ph - 1))
    x = x0 + (x1 - x0) * u
    X = np.broadcast_to(x, (nv, nu)).copy()
    T_ = np.broadcast_to(t[:, None], X.shape)
    line = y0 + 0.012 * (x - x1) ** 2 * 0.35 + 0.5 * np.sin(x * 0.5)
    Y = line[None] - g[..., 0] * size[None]
    Z = g[..., 1] * size[None]
    q = np.stack([X, T_ * 11, X * 0], -1)
    tip = np.exp(-(((T_ - 0.52) / 0.05) ** 2))  # the thin lip
    face = smooth(T_, 0.5, 0.56) * (1 - smooth(T_, 0.9, 1.0))
    back = 1 - smooth(T_, 0.3, 0.42)
    wild = smooth(ph[..., 0], 1.2, 1.9)
    n1 = fbm(q * (1.0, 1, 1), 0.6, 5, 7)
    st = fbm(np.stack([X * 3.2, T_ * 2.2, X * 0], -1), 1.0, 5, 9)  # streaks drawn up the face
    lob = noise(np.stack([X * 1.3, X * 0, X * 0], -1), 1.0, 10) * 0.6 + noise(np.stack([X * 4.0, X * 0, X * 0], -1), 1.0, 11) * 0.4
    Y -= tip * (0.35 * lob + 0.25 * np.abs(noise(np.stack([X * 9, X * 0, X * 0], -1), 1.0, 13))) * np.clip(ph[..., 0], 0, 1.2)
    Z += 0.09 * n1 + 0.05 * st * face - tip * 0.2 * np.abs(lob) + wild * 0.45 * fbm(np.stack([X, Y, Z], -1), 1.1, 5, 15)
    Y += wild * 0.5 * fbm(np.stack([X, Y, Z], -1), 1.1, 5, 16)
    foam = np.clip(tip * 0.9 * (0.4 + 0.6 * np.clip(ph[..., 0], 0, 1)) + face * smooth(st, 0.05, 0.4) * 0.75 + back * smooth(n1, 0.0, 0.4) * 0.6 + wild * 0.95 + smooth(T_, 0.9, 0.96) * 0.85, 0, 1)
    glow_ = np.clip((np.exp(-(((T_ - 0.5) / 0.13) ** 2)) * 0.95 + 0.25 * face) * np.clip(Z / 1.6, 0, 1), 0, 1)
    ends = smooth(u, 0, 0.05)
    put(np.stack([X, Y, Z * ends - 0.6 * (1 - ends)], -1).reshape(-1, 3), faces(nu, nv, False), SEA, "breaker", mask=np.stack([foam, glow_, foam * 0], -1).reshape(-1, 3), sharp=None)


def ruins():
    """What still stands of the temple, far out, and rocks close by."""
    rnd = np.random.default_rng(14)
    for i, (x, y, h, r, lean) in enumerate(((-27, 58, 17, 1.2, 0.05), (-16.5, 60, 19, 1.2, -0.02), (-36, 78, 13, 1.3, -0.1), (30, 70, 15, 1.5, 0.12), (39, 64, 9, 1.5, -0.06), (50, 80, 17, 1.7, 0.03))):
        n = 60
        a = np.linspace(0, math.tau, n, endpoint=False)
        z = np.linspace(-3, h, 90)
        A, Z = np.meshgrid(a, z)
        q = np.stack([np.cos(A) * r, np.sin(A) * r, Z + i * 20], -1)
        rr = r * (1 + 0.1 * (np.abs((Z / 2.4) % 1 - 0.5) > 0.44)) + 0.16 * fbm(q, 0.6, 4, i)
        Z = np.minimum(Z, h - 2.0 * np.clip(fbm(q * (1, 1, 0), 0.7, 3, i + 4) + 0.3, 0, 1))
        v = np.stack([x + rr * np.cos(A) + lean * Z, y + rr * np.sin(A), Z], -1)
        put(v.reshape(-1, 3), faces(n, 90, True), FAR, "pillar", col=np.tile(np.array(srgb(0x4A5254)), (n * 90, 1)), sharp=None)
    # The gate it once guarded: two leaning posts, a tie beam, a lintel that swings up at its ends, one end gone.
    t = np.linspace(-0.22, 1.02, 40)
    top = P(-26.2, 58, 16.6) + (P(-16.9, 60, 18.0) - P(-26.2, 58, 16.6)) * t[:, None] + P(0, 0, 1) * (3.0 * (t - 0.45) ** 2)[:, None]
    tube(top, 0.75, FAR, 4, rough=0.12, tone=0.08)
    tube(top + P(0, 0, 0.95), 0.6, FAR, 4, rough=0.12, seed=2, tone=0.08)
    tube([P(-27.6, 58, 12.8), P(-16.0, 60, 13.8)], 0.5, FAR, 4, rough=0.1, tone=0.08)
    # Rocks at the right edge, near.
    bl = [K.block((1, 1, 0.8), 60 + i, 0.16, 12, (0x23282B, 0x565C5C)) for i in range(5)]
    for m in bl:
        m.materials.append(ROCK)
    for i in range(34):
        x = rnd.uniform(4.5, 15)
        y = rnd.uniform(-16.5, -9)
        s_ = rnd.gamma(2.0, 0.28) + 0.15
        if x < 7.5:
            s_ = min(s_, 0.4)
        s_ = min(s_, 1.9)
        link(bl[i % 5], None, (x, y, sand_z(np.array(x), np.array(y)) + 0.12 * s_), rot(rnd.normal(0, 0.4), rnd.normal(0, 0.4), rnd.uniform(0, 6)), (s_ * 1.3, s_, s_ * 0.9))
        WET.append((x, y, s_ * 0.6))
    # Flotsam: planks, weed, shells.
    for i in range(16):
        x, y = rnd.uniform(-13, 6), rnd.uniform(-20, -13.5)
        if math.hypot(x - HERO[0], y - HERO[1]) < 1.2:
            continue
        a = rnd.uniform(0, PI)
        L = rnd.uniform(0.5, 2.2)
        z = float(sand_z(np.array(x), np.array(y))) + 0.05
        if i < 8:
            beam(P(x, y, z), P(x + L * math.cos(a), y + L * math.sin(a) * 0.6, z + rnd.uniform(-0.03, 0.2)), rnd.uniform(0.04, 0.09), rnd)
        else:
            t = np.linspace(0, 1, 40)
            for j in range(4):
                w = rnd.uniform(0, 9)
                line = np.stack([x + L * (t - 0.5) + 0.2 * np.sin(t * 6 + w), y + 0.25 * np.sin(t * 5 + w * 2), z + 0.02 + 0.03 * np.abs(np.sin(t * 9 + w))], -1)
                tube(line, 0.05 * np.sin(np.clip(t, 0.03, 0.97) * PI) ** 0.5, KELP, 6, flat=0.3, seed=j)


# ---------------------------------------------------------------- rain, spray, picture


def spray():
    """Drops and mist as points: where they are, which way they fly, how large, how bright. Laid on after the render."""
    rnd = np.random.default_rng(77)
    D, M = [], []

    def burst(c, n, up, wide, box=(0.3, 0.3, 0.1), drift=(0.6, 0, 0), size=0.012):
        v = rnd.normal(0, 1, (n, 3)) * wide + P(0, 0, up) * rnd.gamma(2.0, 0.5, (n, 1))
        t = rnd.uniform(0.05, 0.55, (n, 1))
        p = np.asarray(c) + rnd.normal(0, 1, (n, 3)) * box + (v + drift) * t - P(0, 0, 4.9) * t * t
        vel = v + drift - P(0, 0, 9.8) * t
        ok = p[:, 2] > -0.05
        D.append(np.concatenate([p, vel, rnd.gamma(1.6, size, (n, 1))], 1)[ok])

    def mist(c, n, r, box, a):
        p = np.asarray(c) + rnd.normal(0, 1, (n, 3)) * box
        p[:, 2] = np.abs(p[:, 2])
        M.append(np.concatenate([p, rnd.uniform(0.5, 1.4, (n, 1)) * r, rnd.uniform(0.4, 1, (n, 1)) * a], 1))

    # Off the breaking wave's lip, blown back over it, and where it falls.
    x = rnd.uniform(-22, -4, 16000)
    k = np.interp(x, [-22, -12, -4], [0.5, 1.0, 1.4])
    t = rnd.gamma(1.5, 0.35, len(x))
    D.append(np.stack([x + 0.9 * t, -6.6 + rnd.normal(0, 0.35, len(x)) + 1.5 * t, 2.55 + 0.3 * rnd.normal(0, 1, len(x)) + 0.75 * t * k - 0.55 * t * t, 1.5 + 0 * x, 1 + 0 * x, 0.6 - t, rnd.gamma(1.6, 0.009, len(x))], -1))
    for x in np.arange(-21, -3.5, 0.7):
        mist((x, -6.0, 2.9), 26, 0.42, (0.5, 0.6, 0.4), 0.05)
        burst((x, -8.0, 0.3), 600, 2.2, 0.9, (0.5, 0.4, 0.1))
        mist((x, -8.2, 0.5), 14, 0.6, (0.6, 0.5, 0.35), 0.06)
    # Where it hits the body.
    for c, n, up in (((-3.6, -4.5, 0.6), 14000, 6.5), ((-2.4, -3.4, 0.4), 9000, 7.5), ((-4.6, -5.4, 0.6), 7000, 5.0)):
        burst(c, n, up, 1.5, (0.8, 0.6, 0.3))
        mist(P(*c) + P(0.3, 0, 1.0), 150, 0.65, (1.0, 0.7, 1.0), 0.05)
    # Round the planted hand and every tentacle.
    for c in ((4.0, -8.2, 0.1), (4.9, -9.0, 0.1), (5.9, -9.1, 0.1), (6.9, -8.4, 0.1), (5.4, -7.4, 0.2)):
        burst(c, 1500, 3.4, 0.9)
        mist(c, 26, 0.4, (0.4, 0.4, 0.35), 0.05)
    W = np.array(WET)
    for w in W[rnd.choice(len(W), 70)]:
        burst((w[0], w[1], 0.1), 420, 2.4, 0.8, (w[2] * 0.6, w[2] * 0.6, 0.1))
        mist((w[0], w[1], 0.2), 9, 0.6, (0.7, 0.6, 0.35), 0.045)
    # Rain bursting on bell, shoulders, roof.
    for c, n, b in ((bell_at(0, 0.3, 4.3), 9000, (0.9, 0.9, 0.12)), (P(-2.1, 0.0, 7.55), 5000, (0.6, 0.6, 0.08)), (P(3.2, 1.0, 8.2), 7000, (1.5, 0.8, 0.5)), (P(2.1, 0, 7.2), 3000, (0.5, 0.5, 0.1)), (P(-4.6, 0.5, 7.3), 3000, (0.8, 0.25, 0.1))):
        burst(c, n, 1.0, 0.55, b, size=0.006)
        mist(c, 40, 0.35, b, 0.03)
    # Water pouring off the bell's rim and the raised arm.
    for i in range(46):
        a = rnd.uniform(-1.9, 1.9)
        c = bell_at(2.12 * math.sin(a), -2.12 * math.cos(a), 0.0) if i % 3 else ARM_R[rnd.integers(20, 50)] - P(0, 0, 0.5)
        n = 420
        t = rnd.uniform(0, 1, n) ** 1.3 * rnd.uniform(0.5, 1.1)
        D.append(np.stack([c[0] + 0.5 * t + rnd.normal(0, 0.015 + 0.1 * t, n), c[1] + rnd.normal(0, 0.015 + 0.08 * t, n), c[2] - 4.9 * t * t, 0.5 + 0 * t, 0 * t, -9.8 * t - 0.4, rnd.gamma(1.6, 0.0035, n)], -1))
    # Rain on the sand.
    n = 9000
    x, y = rnd.uniform(-16, 8, n), rnd.uniform(-24, -13, n)
    D.append(np.stack([x, y, np.maximum(sand_z(x, y), 0) + rnd.gamma(1.2, 0.03, n), 0 * x + 0.2, 0 * x, rnd.uniform(-1, 1, n), rnd.gamma(1.6, 0.003, n)], -1))
    np.savez(os.path.join(K.CACHE, "bell-spray.npz"), drops=np.concatenate(D).astype(np.float32), mist=np.concatenate(M).astype(np.float32))


def lay_on(px, name):
    if K.arg("dry"):
        return px
    return _lay_on(px, name)


def _lay_on(px, name):
    """Spray, mist and rain over the finished light of the picture (before the lens)."""
    from PIL import Image

    h, w = px.shape[:2]
    cam = bpy.context.scene.camera
    M = np.array(cam.matrix_world)
    tan = 18.0 / cam.data.lens
    _, a_, mist_ = K._read(os.path.join(K.CACHE, name + "-depth.exr"))
    depth = np.where(a_ > 0.001, mist_, 1) * 700.0  # along the view axis
    F = w / 2 / tan
    o = M[:3, 3]

    def to_screen(p):
        c = (p - o) @ M[:3, :3]
        z = np.maximum(-c[:, 2], 0.01)
        return w / 2 + c[:, 0] / z * F, h / 2 - c[:, 1] / z * F, z

    def moonlit(p):
        d = unit(p - o)
        k = np.clip(d @ MOON, 0, 1)
        return 0.16 + 0.3 * k ** 8 + 0.45 * k ** 60

    data = np.load(os.path.join(K.CACHE, "bell-spray.npz"))
    tint = P(0.72, 0.9, 0.95)
    # Mist, soft and quarter size.
    q = 4
    H, W = h // q + 1, w // q + 1
    fog = np.zeros((H, W), np.float32)
    lit = np.zeros((H, W), np.float32)
    dq = depth[::q, ::q]
    dq = np.pad(dq, ((0, H - dq.shape[0]), (0, W - dq.shape[1])), mode="edge")
    m = data["mist"]
    X, Y, Z = to_screen(m[:, :3])
    L = moonlit(m[:, :3])
    for x, y, z, r, a, l in zip(X / q, Y / q, Z, m[:, 3], m[:, 4], L):
        R = r * F / z / q
        if z < 0.5:
            continue
        x0, x1, y0, y1 = int(x - 2.2 * R), int(x + 2.2 * R) + 2, int(y - 2.2 * R), int(y + 2.2 * R) + 2
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
        if x0 >= x1 or y0 >= y1:
            continue
        yy, xx = np.mgrid[y0:y1, x0:x1]
        g = np.exp(-(((xx - x) / R) ** 2 + ((yy - y) / R) ** 2)) * a * 0.4 * np.clip((dq[y0:y1, x0:x1] - z) / 0.7 + 0.5, 0, 1)
        fog[y0:y1, x0:x1] += g
        lit[y0:y1, x0:x1] += g * l
    yy, xx = np.mgrid[0:H, 0:W]
    ragged = np.clip(1 + 1.7 * fbm(np.stack([xx / W * 26, yy / W * 26, xx * 0.0], -1), 1.0, 5, 5), 0.1, 2.5)
    fog, lit = fog * ragged, lit * ragged
    big = lambda a: np.asarray(Image.fromarray(a.astype(np.float32), "F").resize((W * q, H * q), Image.BICUBIC))[:h, :w]
    fog, lit = np.maximum(big(fog), 0), np.maximum(big(lit), 0)
    T = np.exp(-fog)[..., None]
    px = px * T + (lit / np.maximum(fog, 1e-4))[..., None] * (1 - T) * tint
    # Drops, drawn along their flight.
    dr = data["drops"]
    add = np.zeros((h, w), np.float32)
    L = moonlit(dr[:, :3])
    for s in np.linspace(-0.5, 0.5, 7):
        X, Y, Z = to_screen(dr[:, :3] + dr[:, 3:6] * (s * 0.02))
        r = dr[:, 6] * 0.42 * F / Z
        e = np.clip(r * r * 1.6, 0, 0.5) * L / 7 * 1.3
        for dx in (0, 1):
            for dy in (0, 1):
                ix, iy = np.floor(X - 0.5).astype(int) + dx, np.floor(Y - 0.5).astype(int) + dy
                wgt = np.clip(1 - np.abs(X - 0.5 - ix), 0, 1) * np.clip(1 - np.abs(Y - 0.5 - iy), 0, 1)
                ok = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
                ok[ok] &= depth[iy[ok], ix[ok]] > Z[ok] - 0.15
                np.add.at(add, (iy[ok], ix[ok]), (e * wgt)[ok])
    px = px + np.minimum(add, 0.8)[..., None] * tint
    # Rain: many fine streaks, all with the wind, brighter toward the moon.
    rnd = np.random.default_rng(5)
    rain = np.zeros((h, w), np.float32)
    y, x = np.mgrid[0:h:4, 0:w:4]
    c = np.stack([((x + 0.5) / w * 2 - 1) * tan, (1 - (y + 0.5) / h * 2) * tan * h / w, -np.ones(x.shape)], -1) @ M[:3, :3].T
    kl = np.clip(unit(c) @ MOON, 0, 1)
    glow_ = 0.35 + 0.55 * kl ** 10 + 0.7 * kl ** 80
    for n, L_, wd, a, dist in ((11000, 0.022, 0.5, 0.034, 30), (2600, 0.055, 0.7, 0.042, 12), (260, 0.15, 1.3, 0.035, 4)):
        n = int(n)
        x0, y0 = rnd.uniform(-0.1, 1.1, n) * w, rnd.uniform(-0.1, 1.1, n) * h
        ln = L_ * h * rnd.uniform(0.6, 1.5, n)
        sl = 0.2 + rnd.normal(0, 0.025, n) + 0.05 * (x0 / w - 0.5)
        al = a * rnd.uniform(0.35, 1.0, n)
        steps = int(L_ * h * 1.6 * 1.5) + 2
        for s in np.linspace(0, 1, steps):
            X, Y = x0 + ln * s * sl, y0 + ln * s
            f = al * math.sin(PI * min(max(s, 0.02), 0.98)) ** 0.7 * min(1.0, 1.6 * L_ * h / steps)
            for dx in (0, 1) if wd < 1 else (-1, 0, 1, 2):
                ix, iy = np.floor(X).astype(int) + dx, Y.astype(int)
                g = np.clip(1 - np.abs(X - ix) / max(1.0, wd), 0, 1)
                ok = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
                ok[ok] &= depth[iy[ok], ix[ok]] > dist * 0.5
                np.add.at(rain, (iy[ok], ix[ok]), (f * g)[ok])
    g = np.asarray(Image.fromarray(glow_.astype(np.float32), "F").resize((w, h), Image.BICUBIC))
    return px + (np.minimum(rain, 0.5) * g)[..., None] * tint


HERO = P(-7.35, -16.4, 0.0)


PARTS = dict(body=body, head=head, bell=bell_shell, dress=bell_dress, arms=arms, tentacles=tentacles, roof=roof, mast=mast, chains=chains, ruins=ruins, breaker=breaker, sea=sea, sand=sand, spray=spray)


def build(names):
    sc = bpy.context.scene
    for k in names:
        n = len(WET)
        old = set(bpy.data.objects)
        PARTS[k]()
        for o in set(bpy.data.objects) - old:
            o["part"] = k
        sc["wet_" + k] = [float(x) for w in WET[n:] for x in w]
        K.say(k)
    K.keep("bell")


# --reuse opens the last build with the materials made anew; --redo sea,sand builds these parts again.
if K.reuse("bell"):
    old = {m.name: m for m in bpy.data.materials}
    for k, m in old.items():
        m.name = "old " + k
    materials()
    for k, m in old.items():
        if k in bpy.data.materials:
            m.user_remap(bpy.data.materials[k])
    redo = [k for k in PARTS if k in (K.arg("redo", "") or "").split(",")]
    for o in list(bpy.data.objects):
        if o.get("part") in redo:
            bpy.data.objects.remove(o)
    for k in PARTS:
        if k not in redo:
            w = list(bpy.context.scene.get("wet_" + k, []))
            WET += [tuple(w[i : i + 3]) for i in range(0, len(w), 3)]
    if redo:
        build(redo)
else:
    materials()
    build([k for k in PARTS if k not in WITHOUT])

sky = K.Sky(MOON, zenith=0x0B141B, high=0x1C2F39, low=0x41595F, around=0x6E8E94, lit=0x6E8C92, shade=0x10191F, clouds=0.62, scale=0.7, seed=17, power=0.85, disc=0.022, disc_color=0xD8DCCB, spread=14.0, streak=2.2)
sky.light(0.7, 5.0, 0xC6DDE6, 0.012)
# The eye lights the rim, the folds round it and the feelers.
lamp = K.lamp
g = unit(P(-6, -17, 1.5) - EYE)
lamp("POINT", EYE + g * 1.15, (0, 0, 0), 60, 0xF2E3A0, 0.3).visible_glossy = False
lamp("POINT", bell_at(0.0, -1.3, 0.75), (0, 0, 0), 16, 0xF2E3A0, 0.2).visible_glossy = False
# The pale night over the beach, from the front and the left, so the dark side still speaks.
lamp("AREA", (-13, -19, 17), (0, 0, 7), 8000, 0xA8C8D0, 13).visible_glossy = False
k_ = lamp("SPOT", (-10, -13, 15), tuple(bell_at(0, -1.0, 2.6)), 9000, 0xD6E6E4, 0.8)  # on the bronze
k_.data.spot_size, k_.data.spot_blend = 0.36, 0.9
lamp("AREA", (14, -6, 12), (1, 0, 7), 2200, 0x7FA8B8, 8).visible_glossy = False

if VIEW == "wide":
    HERO[2] = float(sand_z(HERO[0:1], HERO[1:2])[0]) - 0.02
    arm, at = K.hero("elian", tuple(HERO), -0.35, dict(J_Bip_R_UpperArm=(0.55, 0.1, -1), J_Bip_R_LowerArm=(0.45, 0.35, -1), J_Bip_R_Hand=(0.4, 0.4, -1), J_Bip_L_UpperArm=(-0.45, -0.05, -1), J_Bip_L_LowerArm=(-0.2, 0.35, -1), J_Bip_R_UpperLeg=(0.2, 0.16, -1), J_Bip_L_UpperLeg=(-0.2, -0.16, -1), J_Bip_C_Head=(0.0, 0.0, 1.0)), 1.8)
    h = np.array(at("J_Bip_R_Hand"))
    d = unit(P(0.62, 0.42, -0.42))
    BLADE = K.steel("blade", 0x8A9098, 0xA8854A, (0.12, 0.25), rust=0.0)
    h = h + P(0.02, 0.02, -0.07)
    tube([h - d * 0.16, h + d * 0.1], 0.017, HORN, 8)
    sd = unit(np.cross(d, P(0, 1, 0.2)))
    tube([h + d * 0.11 - sd * 0.12, h + d * 0.13, h + d * 0.11 + sd * 0.12], 0.016, BLADE, 6, gilded=1)
    tube([h + d * 0.12, h + d * 0.2, h + d * 0.95, h + d * 1.1], [0.03, 0.033, 0.027, 0.002], BLADE, 4, flat=0.25)
    K.camera(tuple(CAM), (-1.75, 0, 5.75), 28)
elif VIEW == "look":  # any place, in plain light: --from x,y,z --to x,y,z
    n = lambda k: tuple(float(v) for v in K.arg(k).split("_"))
    K.camera(n("from"), n("to"), K.arg("lens", 35, float))
    lamp("SUN", n("from"), n("to"), 3.0, 0xFFFFFF, 0.3)
else:
    K.camera((-5.6, -12.2, 4.4), (-0.25, -0.6, 8.1), 40, focus=12.4, fstop=1.6)

for o in bpy.data.objects:  # weed on the near sand mirrors the moon like wire
    if o.get("part") == "ruins" and o.type == "MESH" and any(m and m.name.startswith("kelp") for m in o.data.materials):
        o.hide_render = True
bpy.context.view_layer.update()  # with --regrade nothing else brings the camera's matrix up to date
_finish = K.post.finish
K.post.finish = lambda px, path, **kw: _finish(lay_on(px, "bell-" + VIEW).astype(np.float32), path, **kw)


def far_air(d):
    """Fog against the sky keeps the shapes of the clouds, or a storm would have none."""
    k = smooth(d[..., 2], 0.02, 0.2)[..., None] * 0.8
    return sky.air(d) * sky.power * (1 - k) + sky(d) * k


K.shoot("bell-" + VIEW, sky, (1920, 1080), 110, fog=0.012, fog_height=5.0, fog_base=0, haze=0.0028, patch=0.8, fog_gain=0.95, fog_color=far_air,
        grade=dict(exposure=1.2, bloom=0.4, rays=0.35, rays_from=0.6, contrast=0.14, saturation=1.08, vignette=0.26, lift=(0.0, 0.008, 0.014)))
