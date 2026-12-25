"""The Last Two Suns, a concept picture (#161): blender -b -P suns_concept.py -- [--view wide|close|mask|hands] [--scale 0.5] [--samples 24] [--regrade] [--reuse] [--nohall]

A brother and a sister who share one stolen piece of the dead sun: he keeps its
fire (left, -x), she its cold (right, +x). They float back to back in a ruined
sun temple, the shard between their joined hands. About three and a half metres
tall each, a metre and a half above the floor, looking to -y.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import concept as K
import numpy as np
from concept import PI, Solids, curve, drape, fbm, hang, link, noise, plate, put, ridged, rot, sheet, smooth, tube, unit
from kit import Sock, srgb

grid_faces = K.stone.grid_faces
VIEW = K.arg("view", "wide")
HALL = not K.arg("nohall")
TAU = math.tau
P = lambda *a: np.array(a, float)
K.fresh()

SUN_AT = P(0, 0.42, 5.02)  # the middle of the broken sun disc
SHARD = P(0.0, -1.02, 4.62)
TURN = 0.62
LIFT = 0.65  # they are built standing, then raised off the floor

# ---------------------------------------------------------------- painted cloth


def image(name, rgba):
    """8 bits a channel, stored as square roots (the material squares them), first row on top."""
    h, w = rgba.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=True)
    im.colorspace_settings.is_data = True
    im.alpha_mode = "CHANNEL_PACKED"
    q = np.sqrt(np.clip(rgba, 0, 1)).astype(np.float32)
    im.pixels.foreach_set(q[::-1].ravel())
    im.update()
    im.pack()
    return im


def line(d, w, soft=0.0016):
    return 1 - smooth(np.abs(d), w - soft, w + soft)


def sun_sign(x, y, r):
    """A half-lidded sun: disc, ring and rays, straight and flaming by turns. r: the reach of its rays."""
    d, a = np.hypot(x, y) / r, np.arctan2(x, -y)
    k = a / TAU * 16
    straight = (np.abs(((k + 0.5) % 1) - 0.5) < 0.30 * (1 - d) / 0.62) * (np.floor(k + 0.5) % 2 == 0)
    wav = ((k + 0.5 + 0.14 * np.sin(d * 17)) % 1) - 0.5
    flame = (np.abs(wav) < 0.26 * (1 - d / 0.86) / 0.5) * (np.floor(k + 0.5) % 2 == 1)
    rays = (straight | flame) * (d > 0.42) * (d < 1)
    ring = (np.abs(d - 0.35) < 0.03)
    disc_ = d < 0.26
    return np.clip(rays * 1.0 + ring + disc_, 0, 1)


def scroll(x, y, w, h):
    """A vine running along x with a curl in every bend, in a band of height h around y = 0; one bend per w."""
    c = np.floor(x / w)
    f = (x / w - c) - 0.5
    s = np.where(c % 2 == 0, 1.0, -1.0)
    yy = y / h * s
    stem = np.abs(yy - 0.42 * np.cos(f * PI) * 1.0 + 0.12)
    out = stem < 0.05
    q, r_ = f * w / h, yy + 0.14
    r, a = np.hypot(q, r_), np.arctan2(r_, q)
    sp = np.abs(((np.log(np.maximum(r, 1e-3)) * 1.35 + a / TAU) % 1) - 0.5)
    out = out | ((sp < 0.12) & (r < 0.36) & (r > 0.05)) | (r < 0.07)
    for k in (-0.36, 0.36):
        q2, r2 = (f - k) * w / h, yy - 0.33 + 0.55
        out = out | (np.abs(q2) + np.abs(r2) * 0.55 < 0.13)
    return out.astype(float)


def art(name, him, base, second, ink, wide=1.0, long=1.0, res=1400, seed=0, sides=False, hem=1.0, torn=0.05, cell=0.42, field=0.16, big=None):
    """Colour + tear, and a second picture: r gold thread, g ember, b frost. wide, long in metres: x across, y from the top."""
    w = res
    h = int(res * long / wide)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = (x + 0.5) / w * wide, (y + 0.5) / h * long
    p = np.stack([x, y, x * 0 + seed * 7.1], -1)
    col = np.broadcast_to(np.array(srgb(base), np.float32), (h, w, 3)).copy()
    deep = np.array(srgb(second), np.float32)
    t = smooth(y / long + 0.12 * fbm(p, 1.2, 3, seed), 0.25, 1.0)[..., None]
    col = col + (deep - col) * t
    # Woven tone on tone: suns in an ogee net.
    cx, cy = x / cell, y / (cell * 1.5)
    net = np.abs(np.cos(cx * PI) - np.cos(cy * TAU) * np.sign(1)) 
    lattice = 1 - smooth(net, 0.05, 0.12)
    fx = ((cx + 0.5 * (np.floor(cy) % 2)) % 1 - 0.5) * cell
    fy = (cy % 1 - 0.5) * cell * 1.5
    brocade = np.maximum(sun_sign(fx, fy, cell * 0.4), lattice * 0.7)
    col = col * (1 + field * 3.2 * (brocade[..., None] - 0.25))
    gold = np.zeros((h, w), np.float32)
    # Up from the hem: fine lines, the scroll, a row of half suns, then sparks of thread that thin out.
    e = long - y - torn * 0.5
    edges = [(e, x, wide)]
    if sides:
        edges += [(np.minimum(x, wide - x), y, long)]
    for k, (d, along, L) in enumerate(edges):
        s = hem * (1.0 if k == 0 else 0.62)
        n = max(2, 2 * round(L / (0.24 * s) / 2))
        gold = np.maximum(gold, line(d - 0.075 * s, 0.008 * s))
        gold = np.maximum(gold, line(d - 0.098 * s, 0.004 * s))
        gold = np.maximum(gold, scroll(along / L * n * 0.24 * s, d - 0.19 * s, 0.24 * s, 0.15 * s) * (np.abs(d - 0.19 * s) < 0.082 * s))
        gold = np.maximum(gold, line(d - 0.282 * s, 0.004 * s))
        gold = np.maximum(gold, line(d - 0.302 * s, 0.009 * s))
        if k == 0:
            m = max(2, round(L / (0.5 * s)))
            u = (along / L * m) % 1 - 0.5
            gold = np.maximum(gold, sun_sign(u * L / m, d - 0.302 * s, 0.24 * s) * (d > 0.3 * s))
            stars = K.kit._hash(np.floor(x / 0.05).astype(np.int64), np.floor(y / 0.05).astype(np.int64), np.zeros((h, w), np.int64), seed)
            dot = np.hypot((x / 0.05) % 1 - 0.5, (y / 0.05) % 1 - 0.5) < 0.16
            gold = np.maximum(gold, dot * (stars > 0.72 + 0.28 * smooth(d, 0.5 * s, 1.5 * s)))
    if big:
        for bx, by, br in big:
            gold = np.maximum(gold, sun_sign(x - bx, y - by, br))
    gold = gold * (1 - 0.55 * smooth(fbm(p, 9.0, 4, seed + 2), 0.12, 0.4))
    # The hem: burnt through, or stiff with frost.
    q = np.stack([x, y * 0.25, x * 0 + seed], -1)
    cut = torn * np.clip(0.55 + 1.1 * fbm(q, 3.0, 5, seed + 6), 0, 1.6) * (1.0 if him else 0.55)
    left = long - y - cut
    if sides:
        ex = np.minimum(x, wide - x) - 0.02 * np.clip(fbm(np.stack([y, np.sign(x - wide / 2), y * 0], -1), 4.0, 4, seed) + 0.1, 0, 1)
        left = np.minimum(left, ex)
    frost = ember = np.zeros((h, w), np.float32)
    if him:
        hole = 0.62 - (fbm(p, 2.6, 5, seed + 8) + 0.5) - 0.55 * smooth(left, 0.5, 0.0) * 0.55 + 0.12
        left = np.minimum(left, np.where(left < 0.55, hole * 0.35, 9))
        char = 1 - smooth(left + 0.05 * fbm(p, 6, 3, seed), 0.012, 0.13)
        col = col * (1 - 0.93 * char[..., None])
        gold = gold * (1 - char)
        ember = np.exp(-np.maximum(left, 0) / 0.011) * (0.35 + 0.9 * np.clip(0.5 + fbm(p, 5.0, 3, seed + 9), 0, 1)) + 0.4 * char * (ridged(p, 9.0, 3, seed + 3) > 0.83)
    else:
        climb = 1 - smooth(left + 0.42 * fbm(p, 2.4, 5, seed + 9), 0.0, 0.5)
        fern = ridged(p, 7.0, 5, seed + 5)
        frost = np.clip(climb * (0.35 + 0.9 * smooth(fern, 0.55, 0.85)), 0, 1)
        col = col + (np.array((0.80, 0.90, 1.0), np.float32) - col) * (frost * 0.85)[..., None]
        gold = gold * (1 - 0.5 * frost)
    a = smooth(left, 0.0, 0.004)
    A = image(name, np.concatenate([col, a[..., None]], -1))
    B = image(name + "_m", np.stack([gold, np.clip(ember, 0, 1), frost, gold * 0 + 1], -1))
    return A, B


def robe(name, pics, gold=0xE0A94A, through=0.22, rough=0.72, sheen=0.35, sheer=0.0, ember=7.0):
    """Cloth painted by `art`: thread shines, burnt hems glow, frost glitters."""
    m, g, b, out = K._mat(name)
    uv, p = g.uv(), K._where(g)
    ti = [g.node("ShaderNodeTexImage", image=i, extension="EXTEND", interpolation="Cubic") for i in pics]
    for t in ti:
        g.put(t.inputs[0], uv)
    c = Sock(g, ti[0].outputs[0])
    c = g.mul(c, c)
    r, e, f = (k * k for k in g.rgb(Sock(g, ti[1].outputs[0])))
    n = g.noise(p, 2.2, 5, 0.4, rough=0.62)
    fine = g.noise(p, 70.0, 3)
    c = g.scale(c, 0.6 + n * 0.8)
    r = r.step(0.25, 0.6)
    g.put(b.inputs["Base Color"], g.mix(c, srgb(gold), r))
    g.put(b.inputs["Metallic"], r * 0.95)
    g.put(b.inputs["Roughness"], g.lerp(g.lerp(rough, 0.3, r), 0.28, f * fine.step(0.45, 0.6)))
    g.put(b.inputs["Sheen Weight"], sheen)
    if ember:
        g.put(b.inputs["Emission Color"], g.mix((1.0, 0.10, 0.008), (1.0, 0.42, 0.08), e.step(0.4, 1.0)))
        g.put(b.inputs["Emission Strength"], e * ember * fine.step(0.2, 0.6))
    K._bump(g, b, r * 0.9 + n * 0.25 + fine * 0.12 + f * fine * 0.8, 0.5, 0.012)
    tr = g.node("ShaderNodeBsdfTranslucent")
    g.put(tr.inputs[0], g.scale(c, 1.4))
    mx = g.node("ShaderNodeMixShader")
    g.put(mx.inputs[0], (1.0 - r) * through)
    g.l.new(b.outputs[0], mx.inputs[1])
    g.l.new(tr.outputs[0], mx.inputs[2])
    hole = g.node("ShaderNodeMixShader")
    al = Sock(g, ti[0].outputs[1])
    if sheer:
        al = al * (1.0 - sheer * (1.0 - r.max(f)))
    g.put(hole.inputs[0], al)
    g.l.new(g.node("ShaderNodeBsdfTransparent").outputs[0], hole.inputs[1])
    g.l.new(mx.outputs[0], hole.inputs[2])
    g.l.new(hole.outputs[0], out.inputs[0])
    return m


# ---------------------------------------------------------------- other matter


def porcelain(name, tint, crack, soot, cold):
    """Mask: r gold leaf, g cracks filled with gold, b dark drawn lines. Col: shade in the hollows."""
    m, g, b, _ = K._mat(name)
    p = K._where(g)
    r, k, d = g.rgb(g.attr("Mask"))
    n = g.noise(p, 9.0, 5, 0.3)
    c = g.mul(srgb(tint), g.attr("Col"))
    c = g.mix(c, srgb(soot), (n.step(0.56, 0.8) * 0.35).sat())
    c = g.mix(c, (0.02, 0.012, 0.01), d)
    au = r.max(k)
    c = g.mix(c, g.mix(srgb(0xD79A35), srgb(0xF6D48A), n), au)
    g.put(b.inputs["Base Color"], c)
    g.put(b.inputs["Metallic"], au)
    g.put(b.inputs["Roughness"], g.lerp(0.26, 0.24, au) + n * 0.12)
    g.put(b.inputs["Subsurface Weight"], (1.0 - au) * 0.12)
    b.inputs["Subsurface Radius"].default_value = (0.05, 0.03, 0.02) if not cold else (0.02, 0.03, 0.05)
    b.inputs["Coat Weight"].default_value = 0.5
    b.inputs["Coat Roughness"].default_value = 0.12
    K._bump(g, b, n * 0.3 + g.noise(p, 60.0, 3) * 0.12, 0.12, 0.01)
    return m


def ice(name="ice", tint=0xA9D4F2, inner=0.35, clear=0.45, scale=1.0):
    m, g, b, out = K._mat(name)
    p = Sock(g, g._one("ShaderNodeNewGeometry").outputs["Position"])
    n = g.noise(p, 5.0 / scale, 6, 0.8, rough=0.65)
    v = g.voronoi(p, 4.0 / scale, "DISTANCE_TO_EDGE")
    white = (n.step(0.5, 0.7) * 0.7 + (1.0 - v.step(0.0, 0.05)) * 0.5).sat()
    g.put(b.inputs["Base Color"], g.mix(srgb(tint), (0.9, 0.96, 1.0), white))
    g.put(b.inputs["Roughness"], 0.06 + white * 0.4)
    b.inputs["IOR"].default_value = 1.31
    g.put(b.inputs["Transmission Weight"], (1.0 - white) * clear)
    b.inputs["Subsurface Weight"].default_value = 0.3
    b.inputs["Subsurface Radius"].default_value = (0.05 * scale, 0.12 * scale, 0.2 * scale)
    b.inputs["Emission Color"].default_value = (0.25, 0.55, 1.0, 1)
    b.inputs["Emission Strength"].default_value = inner * 0.3
    K._bump(g, b, n + white * 0.4, 0.35, 0.04 * scale)
    return m


def flame_mat():
    """Torn sheets of fire. uv: across and along; Col: r seed, g heat, b length over width."""
    m, g, b, out = K._mat("fire")
    seed, heat, ratio = g.rgb(g.attr("Col"))
    u, v, _ = g.xyz(g.uv())
    e = 1.0 - (u * 2.0 - 1.0).abs()
    big = g.noise(g.join(u * 1.6, v * ratio * 0.55, seed * 37.0), 1.0, 3, 0.6)
    w = u + (big - 0.5) * 0.9
    streak = g.noise(g.join(w * 5.5, v * ratio * 0.75, seed * 91.0), 1.0, 6, 0.9, rough=0.62)
    fil = 1.0 - ((g.noise(g.join(w * 4.0, v * ratio * 0.5, seed * 53.0 + 9.0), 1.0, 4, 1.2) - 0.5).abs() * 9.0).sat()
    body = e * 1.15 - v * 0.75 + (streak - 0.5) * 2.6 + (big - 0.5) * 0.9 - 0.12 + heat * 0.3
    root = v.step(0.0, 0.1)
    a = (body.step(0.02, 0.22) * (0.42 + fil * 0.58) * e.step(0.0, 0.2) * root * (1.0 - v.step(0.86, 1.0))).sat()
    t = (body * 0.62 + fil * 0.28 + heat * 0.18 - v * 0.2).sat()
    c = g.mix((0.55, 0.035, 0.003), (1.9, 0.30, 0.018), t.step(0.08, 0.38))
    c = g.mix(c, (3.4, 1.25, 0.14), t.step(0.4, 0.72))
    c = g.mix(c, (5.0, 3.1, 1.0), t.step(0.74, 0.98))
    em = g.node("ShaderNodeEmission")
    g.put(em.inputs[0], c)
    mx = g.node("ShaderNodeMixShader")
    g.put(mx.inputs[0], a)
    g.l.new(g.node("ShaderNodeBsdfTransparent").outputs[0], mx.inputs[1])
    g.l.new(em.outputs[0], mx.inputs[2])
    g.l.new(mx.outputs[0], out.inputs[0])
    return m


def hall_mat():
    """The stone of the hall: burnt where x < 0, frozen where x > 0. Mask r: inlaid brass, g: more embers, b: more ice."""
    m, g, b, _ = K._mat("hall")
    p = Sock(g, g._one("ShaderNodeNewGeometry").outputs["Position"])
    x, y, z = g.xyz(p)
    n1 = g.noise(p, 0.7, 7, 0.4, rough=0.62)
    n2 = g.noise(p, 9.0, 6, rough=0.66)
    n0 = g.noise(p, 0.22, 4, 0.5)
    brass, hot, cold = g.rgb(g.attr("Mask"))
    side = x + (n1 - 0.5) * 3.0
    fire, frost = side.step(0.4, -2.2), side.step(-0.3, 2.0)
    c = g.scale(g.attr("Col"), n1.step(0.2, 0.8) * 0.8 + n2 * 0.6 + 0.2)
    c = g.mix(c, g.scale(c, (0.16, 0.13, 0.12)) if False else g.mul(c, (0.20, 0.155, 0.14)), fire * n0.step(0.25, 0.6))
    up = g.xyz(g.geo("Normal"))[2]
    rime = (frost * ((up.step(0.35, 0.85) * 0.75 + n0.step(0.45, 0.62) * 0.6) * n1.step(0.3, 0.55) + n2.step(0.55, 0.7) * 0.35) + cold).sat()
    c = g.mix(c, g.mul(c, (0.55, 0.78, 1.0)), frost)
    c = g.mix(c, (0.66, 0.80, 0.93), rime * 0.85)
    ao = K._ao(g, 0.6)
    c = g.scale(c, 0.3 + 0.7 * ao)
    br = brass.step(0.4, 0.6)
    c = g.mix(c, g.mix(srgb(0x8A6126), srgb(0xD9A552), n2), br)
    g.put(b.inputs["Base Color"], c)
    g.put(b.inputs["Metallic"], br * (1.0 - rime))
    wet = (frost * n0.step(0.4, 0.56) * (1.0 - rime) * up.step(0.6, 0.9)).sat()
    g.put(b.inputs["Roughness"], g.lerp(g.lerp(g.lerp(0.62, 0.42, fire), 0.1, wet), 0.3, br))
    w = g.noise(p, 2.2, 4, rough=0.6)
    cr = g.voronoi(g.vec("ADD", p, g.scale(g.join(w, n1, w), 0.9)), 0.62, "DISTANCE_TO_EDGE")
    crack = 1.0 - cr.step(0.004, 0.032)
    where = (n0.step(0.46, 0.62) * z.step(7.0, 0.0) * side.step(-0.6, -2.5) + hot).sat()
    glow_ = (crack * where + hot * n2.step(0.35, 0.7)).sat()
    g.put(b.inputs["Emission Color"], g.mix((1.0, 0.07, 0.004), (1.0, 0.38, 0.06), glow_.step(0.5, 1.0)))
    g.put(b.inputs["Emission Strength"], glow_ * (n2 + 0.3) * 9.0)
    K._bump(g, b, n2 * 0.5 + n1 * 1.4 - crack * 0.6 + rime * n2 * 0.5, 0.8, 0.06)
    return m


GILT = K.steel("gilt", 0xB07A2C, 0xD9A24A, (0.2, 0.42), scale=1.2, rust=0.0, bright=0xFFE3A8, dirt=0.12, grime=0x2A1808)
PALE = K.steel("palegilt", 0xB48E54, 0xD9BC84, (0.2, 0.42), scale=1.2, rust=0.0, bright=0xFFF4DA, dirt=0.12, grime=0x20222A)
BRASS = K.steel("brass", 0x6A4A22, 0x9A6C2E, (0.3, 0.55), scale=3.0, rust=0.12, bright=0xE8C383)
ICE = ice()
RIME = ice("rime", 0xC2DEF0, 0.2, 0.15, 3.0)
FIRE = flame_mat()
STONE = hall_mat()
DARK = K.plain("dark", 0x060506, 0.95)
METAL = dict(him=GILT, her=PALE)

ASH, EMBER, BONE, PALEBLUE = 0x17120F, 0x5E100A, 0xD9D2C3, 0x86AECB


def cloths():
    q = 0.55 if K.arg("scale", 1.0, float) < 0.45 else 1.0
    r = lambda n: int(n * q)
    M = {}
    for him, k in ((True, "him"), (False, "her")):
        outer, outer2 = (ASH, 0x0E0908) if him else (BONE, 0xB9C9D6)
        inner, inner2 = (EMBER, 0x8A1C08) if him else (PALEBLUE, 0xA9CBE2)
        s = 1 if him else 11
        M[k] = dict(
            mantle=robe(k + "mantle", art(k + "mantle", him, outer, outer2, 0, 4.4, 4.6, r(1900), s, True, 1.0, 0.3, 0.5)),
            skirt=robe(k + "skirt", art(k + "skirt", him, inner, inner2, 0, 5.2, 3.6, r(2000), s + 1, False, 0.9, 0.3, 0.4, 0.22)),
            sleeve=robe(k + "sleeve", art(k + "sleeve", him, outer, outer2, 0, 2.6, 1.5, r(1300), s + 2, False, 0.85, 0.1, 0.34)),
            under=robe(k + "under", art(k + "under", him, inner, inner2, 0, 1.6, 1.5, r(900), s + 3, False, 0.6, 0.08, 0.3, 0.22)),
            stole=robe(k + "stole", art(k + "stole", him, inner, inner2, 0, 0.42, 2.9, r(420), s + 4, True, 0.75, 0.16, 0.2, 0.2, big=[(0.21, 0.55, 0.14), (0.21, 1.15, 0.12), (0.21, 1.75, 0.14)])),
            cape=robe(k + "cape", art(k + "cape", him, outer, outer2, 0, 3.4, 0.75, r(2000), s + 5, False, 0.8, 0.05, 0.26)),
            hood=robe(k + "hood", art(k + "hood", him, outer, outer2, 0, 1.6, 0.8, r(900), s + 6, False, 0.55, 0.0, 0.22, 0.2), ember=0),
            veil=robe(k + "veil", art(k + "veil", him, inner if him else 0xE8F0F6, inner2 if him else 0xCFE2F0, 0, 0.9, 3.4, r(700), s + 7, True, 0.55, 0.3, 0.3, 0.2), sheer=0.45, through=0.45),
            silk=K.plain(k + "silk", outer, 0.6, Sheen_Weight=0.4),
        )
    return M


# ---------------------------------------------------------------- the two of them

FIG = {}


def ik(a, c, l1, l2, pole):
    d = c - a
    L = min(np.linalg.norm(d), (l1 + l2) * 0.995)
    u = unit(d)
    t = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    h = math.sqrt(max(l1 * l1 - t * t, 0))
    q = np.asarray(pole, float)
    q = unit(q - u * (q @ u))
    return a + u * t + q * h, a + u * L


for who, s in (("him", -1), ("her", 1)):
    R = rot(0, 0, s * TURN)
    T = P(s * 0.60, 0.05, 0.0 if s < 0 else -0.06)
    W = lambda p, R=R, T=T: T + np.asarray(p, float) @ R.T
    F = dict(s=s, R=R, T=T, W=W)
    F["head"] = W((0, -0.10, 5.0))
    F["Rh"] = rot(0, 0, s * TURN * 0.42) @ rot(0.13, 0, 0) @ rot(0, s * 0.07, 0)
    F["neck"] = W((0, -0.01, 4.62))
    F["sho"] = {q: W((q * 0.37, 0.0, 4.44)) for q in (-1, 1)}
    if s < 0:
        hands = {-1: P(-2.02, -0.42, 4.98), 1: P(-0.17, -0.80, 3.97)}
    else:
        hands = {1: P(1.98, -0.62, 4.42), -1: P(0.19, -0.84, 3.90)}
    F["el"], F["ha"] = {}, {}
    for q in (-1, 1):
        inner = q == -s
        F["el"][q], F["ha"][q] = ik(F["sho"][q], hands[q], 0.74, 0.70, (s * 0.7, 0.5, -0.9) if inner else (s * 0.1, 0.35, -1))
    F["legs"] = [(W((0.12, 0, 3.35)), W((0.17, -0.26, 2.55)), W((0.14, 0.12, 1.75))), (W((-0.12, 0, 3.35)), W((-0.12, -0.06, 2.5)), W((-0.07, 0.18, 1.65)))]
    FIG[who] = F


def frame(z, palm):
    """A hand's turn: local z to the fingertips, local -y out of the palm."""
    Z = unit(z)
    Y = -unit(np.asarray(palm, float) - Z * (np.asarray(palm, float) @ Z))
    return np.stack([np.cross(Y, Z), Y, Z], 1)


def face(who):
    """A calm mask: closed eyes, a long nose, shut lips. Half of it under a golden sun."""
    F = FIG[who]
    inner = -F["s"]  # the half next to the other one carries the sun
    nt, nr = 900, 520
    th, t = np.meshgrid(np.linspace(0, TAU, nt, endpoint=False), np.linspace(0.0, 1.0, nr) ** 0.9 * (PI / 2 * 0.985))
    rho = np.sin(t)
    X, Y = rho * np.cos(th), rho * np.sin(th)
    x = X * 0.35 * (1 - 0.30 * smooth(-Y, 0.12, 1.05) ** 1.0 - 0.04 * smooth(Y, 0.4, 1.0))
    y = Y * np.where(Y > 0, 0.50, 0.54)
    z = 0.34 * np.cos(t) ** 0.82
    G = lambda cx, cy, sx, sy: np.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2))
    ax = np.abs(x)
    G2 = lambda cx, cy, sx, sy: np.exp(-(((ax - cx) / sx) ** 2) - (((y - cy) / sy) ** 2))
    # Forehead, brow, sockets.
    z = z - 0.028 * G(0, 0.36, 0.3, 0.12)
    brow_y = 0.135 + 0.055 * np.sin(np.clip((ax - 0.03) / 0.27, 0, 1) * PI * 0.62) - 0.02 * smooth(ax, 0.2, 0.3)
    z = z + 0.022 * np.exp(-(((y - brow_y) / 0.028) ** 2)) * smooth(ax, 0.015, 0.06) * (1 - smooth(ax, 0.24, 0.31))
    z = z - 0.062 * G2(0.132, 0.055, 0.075, 0.052) - 0.03 * G2(0.05, 0.075, 0.028, 0.045)
    # Lids over round eyes; the seam where they meet hangs like a thread.
    z = z + 0.042 * np.sqrt(np.clip(1 - ((ax - 0.135) / 0.082) ** 2 - ((y - 0.045) / 0.05) ** 2, 0, 1))
    k = np.clip((ax - 0.135) / 0.078, -1.25, 1.3)
    lash = 0.022 + 0.021 * k ** 2 * np.where(k < 0, 0.8, 1.0) - 0.004 * k
    on = 1 - smooth(np.abs(k), 0.95, 1.12)
    d_l = y - lash
    z = z - 0.012 * np.exp(-((d_l / 0.0045) ** 2)) * on + 0.007 * np.exp(-(((d_l - 0.011) / 0.007) ** 2)) * on
    crease = 0.088 - 0.03 * k ** 2 + 0.003 * k
    z = z - 0.007 * np.exp(-(((y - crease) / 0.006) ** 2)) * (1 - smooth(np.abs(k), 0.8, 1.1))
    # Nose: a narrow ridge that ends in a fine tip, wings, the cut beneath.
    down = smooth(y, 0.14, -0.13)
    width = 0.021 + 0.017 * down
    fall = smooth(y, -0.158, -0.132)
    ridge = (0.028 + 0.088 * down ** 1.15) * np.exp(-((ax / width) ** 2.2)) * fall * (1 - smooth(y, 0.1, 0.2))
    z = z + ridge + 0.024 * G(0, -0.118, 0.026, 0.022) * fall
    z = z + 0.028 * G2(0.040, -0.128, 0.015, 0.017) - 0.016 * G2(0.020, -0.152, 0.011, 0.006)
    z = z - 0.012 * G2(0.062, -0.12, 0.01, 0.03)
    # Mouth.
    m = -0.262 + 0.010 * np.exp(-((ax - 0.030) / 0.02) ** 2) * 0.6 - 0.006 * np.exp(-((ax / 0.016) ** 2)) + 0.006 * smooth(ax, 0.06, 0.1)
    dm = y - m
    lip = np.sqrt(np.clip(1 - (ax / 0.098) ** 2, 0, 1))
    z = z + 0.028 * G(0, -0.262, 0.1, 0.055)
    up_h = (0.030 - 0.007 * np.exp(-((ax / 0.012) ** 2))) * lip + 1e-4
    lo_h = 0.036 * lip ** 1.3 + 1e-4
    upper = np.sqrt(np.clip(1 - ((dm - up_h * 0.45) / (up_h * 0.62)) ** 2, 0, 1)) * lip
    lower = np.sqrt(np.clip(1 - ((dm + lo_h * 0.5) / (lo_h * 0.62)) ** 2, 0, 1)) * lip
    z = z + 0.016 * upper + 0.022 * lower - 0.014 * np.exp(-((dm / 0.0045) ** 2)) * (1 - smooth(ax, 0.095, 0.108)) - 0.010 * G2(0.108, -0.262, 0.012, 0.014)
    z = z - 0.010 * G(0, -0.205, 0.009, 0.026) - 0.022 * G(0, -0.325, 0.06, 0.02)
    # Cheeks, hollow beneath, chin.
    z = z + 0.028 * G2(0.205, -0.035, 0.075, 0.055) - 0.026 * G2(0.205, -0.20, 0.06, 0.09) + 0.036 * G(0, -0.415, 0.065, 0.05)
    q = np.stack([x, y, z * 0 + (3 if who == "him" else 8)], -1)
    # The golden half sun: its middle on the brow, rays over the cheek and forehead.
    cx, cy = 0.0, 0.075
    dx, dy = (x - cx) * inner, y - cy
    r, a = np.hypot(dx, dy), np.arctan2(dy, dx)
    kk = a / PI * 9
    n_ = np.floor(kk + 0.5)
    wav = kk + 0.5 - n_ - 0.5 + np.where(n_ % 2 == 0, 0.0, 0.15 * np.sin(r * 46))
    reach = np.where(n_ % 2 == 0, 0.52, 0.42)
    ray = 0.44 * np.clip(1 - (r - 0.215) / (reach - 0.2), 0, 1) ** 0.8 - np.abs(wav)
    sun = np.maximum((0.228 - r) * 60, ray * 14) * 1.0
    sun = np.minimum(sun, dx * 220 + 0.6)
    leaf = smooth(sun, 0.0, 0.9)
    lid = np.abs((ax - 0.137) / 0.104) ** 1.5 + np.abs((y - 0.047 - 0.10 * (ax - 0.137)) / 0.050) ** 1.35
    leaf = leaf * smooth(lid, 0.93, 1.0)
    ringed = np.exp(-(((r - 0.212) / 0.006) ** 2)) - 0.8 * np.exp(-(((r - 0.196) / 0.004) ** 2)) + 0.7 * np.exp(-(((lid - 1.08) / 0.05) ** 2))
    chase = 0.5 * np.cos(np.clip(a * 36, -200, 200)) * smooth(r, 0.12, 0.15) * (1 - smooth(r, 0.18, 0.19))
    spine = np.clip(1 - np.abs(wav) / 0.4, 0, 1) * smooth(r, 0.22, 0.24)
    z = z + leaf * smooth(rho, 0.985, 0.93) * (0.011 + 0.006 * ringed + 0.0022 * chase + 0.006 * spine)
    # Cracks, mended with gold: a few long ones that branch.
    s_ = 21 if who == "him" else 44
    warp = np.stack([fbm(q, 5.0, 4, s_), fbm(q, 5.0, 4, s_ + 1), q[..., 2] * 0], -1) * 0.13
    f1, f2 = fbm(q + warp, 2.6, 3, s_ + 2), fbm(q + warp * 1.4, 5.0, 3, s_ + 3)
    c1 = np.abs(f1 - 0.03) / (np.hypot(np.gradient(f1, axis=1) / (np.gradient(th, axis=1) * np.maximum(rho, 0.02) * 0.35), np.gradient(f1, axis=0) / (np.gradient(t, axis=0) * 0.35 * np.maximum(np.cos(t), 0.1))) + 1e-3)
    c2 = np.abs(f2) / (np.hypot(np.gradient(f2, axis=1) / (np.gradient(th, axis=1) * np.maximum(rho, 0.02) * 0.35), np.gradient(f2, axis=0) / (np.gradient(t, axis=0) * 0.35 * np.maximum(np.cos(t), 0.1))) + 1e-3)
    spot = smooth(-dx + 0.8 * fbm(q, 2.0, 3, s_ + 6), -0.12, 0.02) * smooth(np.hypot(x * 1.2, y + 0.03), 0.06, 0.18)
    crack = np.maximum((1 - smooth(c1, 0.0021, 0.0036)) * spot, (1 - smooth(c2, 0.0012, 0.0022)) * spot * smooth(fbm(q, 3.0, 2, s_ + 9), 0.02, 0.1)) * (1 - leaf)
    z = z + 0.0022 * crack
    ink = np.exp(-((d_l / 0.0042) ** 2)) * (1 - smooth(np.abs(k), 1.0, 1.15)) * 0.9 + 0.55 * np.exp(-((dm / 0.0035) ** 2)) * (1 - smooth(ax, 0.09, 0.1))
    # A thin tear line under the open half's eye: soot for him, blue for her.
    shade = 1 - 0.34 * G2(0.132, 0.075, 0.085, 0.045) - 0.12 * G2(0.2, -0.2, 0.06, 0.08)
    col = np.repeat(shade[..., None], 3, -1)
    lips = np.maximum(upper, lower)[..., None] * 0.75
    paint = np.array((0.50, 0.12, 0.09) if who == "him" else (0.42, 0.55, 0.75))
    col = col * (1 - lips) + paint * lips
    lidc = (G2(0.135, 0.06, 0.07, 0.03) * 0.42)[..., None]
    col = col * (1 - lidc) + np.array((0.45, 0.2, 0.16) if who == "him" else (0.45, 0.6, 0.85)) * lidc
    size = 0.50
    v = np.stack([x, -(z - 0.14), y], -1) * size
    v = np.concatenate([v, (v[-1:] + P(0, 0.05, 0)) * (0.97, 1, 0.97)])
    pad = lambda A: np.concatenate([A, A[-1:]])
    mask = np.stack([pad(leaf), pad(crack), np.clip(pad(ink) * (1 - pad(leaf)), 0, 1)], -1)
    mat = porcelain(who + "mask", 0xF4EDE2 if who == "him" else 0xEAF1F8, 0, 0x6A5144 if who == "him" else 0xB9D3EA, who == "her")
    put(v.reshape(-1, 3), grid_faces(nt, nr + 1, True)[:, ::-1], mat, "mask", F["head"], F["Rh"], col=pad(col).reshape(-1, 3), mask=mask.reshape(-1, 3), sharp=None)


def hood(who, M):
    F = FIG[who]
    nu, nv = 200, 90
    a, t = np.meshgrid(np.linspace(-PI, PI, nu), np.linspace(0, 1, nv))  # a = 0 at the crown, ±π under the chin
    ca, sa = np.cos(a), np.sin(a)
    up = np.where(ca > 0, 0.315, 0.31)
    swell = 1 + 0.30 * np.sin(np.clip(t * 1.35, 0, 1) * PI) * (0.7 + 0.3 * ca)
    close = np.sqrt(np.clip(1 - np.clip((t - 0.42) / 0.58, 0, 1) ** 2.2, 0, 1))
    peak = 0.045 * np.exp(-((a / 0.3) ** 2)) * (1 - t)
    fold = 0.028 * np.sin(a * 9 + 3 * t + 2 * np.sin(a * 2)) * smooth(np.abs(a), 0.5, 1.6) * smooth(t, 0.02, 0.4) + 0.03 * fbm(np.stack([a * 0.5, t * 2, a * 0 + F["s"]], -1), 1.6, 3, 3) * smooth(t, 0.0, 0.3)
    r = (swell * close + fold * 4 * close)
    x = 0.212 * sa * r
    z = up * ca * r + peak + 0.02
    y = -0.10 - 0.075 * np.clip(ca, 0, 1) + 0.08 * np.clip(-ca, 0, 1) + 0.47 * t
    v = np.stack([x, y, z], -1)
    ob = put(v.reshape(-1, 3), grid_faces(nu, nv, False), M["hood"], "hood", F["head"], F["Rh"], uv=np.stack([(a / TAU + 0.5), t * 0.98], -1).reshape(-1, 2), sharp=None)
    ob.modifiers.new("thick", "SOLIDIFY").thickness = -0.012
    brim = v[0] @ F["Rh"].T + F["head"]
    tube(brim, 0.011, METAL[who], 10, flutes=3, twist=60, gilded=1)
    put(np.array([[0.19 * math.cos(b), 0.07, 0.29 * math.sin(b)] for b in np.linspace(0, TAU, 40, endpoint=False)]), [np.arange(40)[None]], DARK, "dark", F["head"], F["Rh"])
    # A small jewelled drop at the crown of the hood and chains of beads from the brow to the temples.
    for q in (-1, 1):
        c = curve(*(F["head"] + F["Rh"] @ P(q * x_, y_, z_) for x_, y_, z_ in ((0.0, -0.215, 0.285), (0.09, -0.185, 0.215), (0.165, -0.10, 0.11), (0.185, -0.05, 0.0))), k=26)
        K.studs(c, 0.0065, METAL[who])
    return v


def collar(who, M):
    """A tall open collar that rises behind the hood like the wings of a throne."""
    F = FIG[who]
    nu, nv = 160, 60
    u, t = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    a = PI + u * 2.35  # from the back round to the front
    h = (0.40 + 0.20 * np.exp(-(((np.abs(u) - 0.52) / 0.2) ** 2)) + 0.05 * np.cos(u * 9)) * (1 - smooth(np.abs(u), 0.72, 1.0) * 0.72)
    r = 0.165 + (0.17 + 0.05 * np.abs(u)) * t ** 1.5
    v = np.stack([r * 1.12 * np.sin(a), -r * np.cos(a) + 0.03 + 0.05 * t, -0.06 + h * t], -1)
    v[..., 1] += 0.012 * np.cos(u * PI * 14) * t
    A = F["R"]
    k = np.stack([u * 0.5 + 0.5, t * 0.98], -1).reshape(-1, 2)
    ob = put(v.reshape(-1, 3), grid_faces(nu, nv, False), M["hood"], "collar", F["neck"], A, uv=k, sharp=None)
    ob.modifiers.new("t", "SOLIDIFY").thickness = 0.014
    edge = np.concatenate([v[:, 0], v[-1], v[::-1, -1]]) @ A.T + F["neck"]
    tube(edge, 0.010, METAL[who], 8, gilded=1)
    for i in range(0, nu, 20):
        tube(v[:, min(i + 9, nu - 1)] @ A.T + F["neck"] , np.linspace(0.009, 0.005, nv), METAL[who], 8, gilded=1)


def body(who):
    """The shape under the cloth, also what stops it."""
    F = FIG[who]
    W = F["W"]
    s = Solids()
    s.limb(W((0, 0.0, 3.36)), W((0, -0.02, 3.80)), 0.20, 0.145)
    s.limb(W((0, -0.02, 3.80)), W((0, -0.02, 4.22)), 0.15, 0.205)
    s.ball(W((0, -0.03, 4.2)), (0.25, 0.2, 0.24))
    s.limb(W((0, 0.0, 4.34)), F["neck"], 0.17, 0.095)
    s.limb(F["neck"], F["head"], 0.09, 0.09)
    for q in (-1, 1):
        s.limb(W((0, 0.0, 4.36)), F["sho"][q], 0.15, 0.115)
        s.limb(F["sho"][q], F["el"][q], 0.10, 0.062)
        s.limb(F["el"][q], F["ha"][q], 0.062, 0.042)
    for h, k, f in F["legs"]:
        s.limb(h, k, 0.15, 0.10)
        s.limb(k, f, 0.10, 0.06)
    v, f = s.melt(1.0, 0.022, 16000, lambda v, n: v + n * (0.006 * np.sin(v[:, 2] * 40 + 4 * fbm(v, 3.0, 2, 1)))[:, None])
    return v, f


def ring_sheet(F, z, rx, ry, L, nu, nv, spread, seed, drift, a0=-PI * 1.03, a1=PI * 1.03, folds=16, amp=0.05, start=0.0):
    """A skirt: hangs from an oval round the body; spread: how far its hem stands out; drift: where it leans (world)."""
    a, S = np.meshgrid(np.linspace(a0, a1, nu), np.linspace(0, 1, nv))
    rr = 1 + S * 0
    flare = spread * S ** 1.25 + amp * np.sin(a * folds + seed + 2 * S) * smooth(S, 0.0, 0.25) * (0.4 + S) + 0.01 * (a - a0)
    o = np.stack([np.sin(a), -np.cos(a)], -1)
    v = np.stack([(rx * rr + flare) * o[..., 0], (ry * rr + flare) * o[..., 1], z - L * S * 0.97 + start * 0], -1)
    v = v @ F["R"].T + F["T"] + (S ** 1.6)[..., None] * np.asarray(drift, float)
    uv = np.stack([(a - a0) / (a1 - a0), 1 - S], -1).reshape(-1, 2)
    return v.reshape(-1, 3), grid_faces(nu, nv, False), uv, (S.ravel() < 0.6 / nv).astype(float)


def sleeve(F, q, r0, r1, drop, nu, nv, ext, seed):
    """A wide sleeve round an arm: v runs from shoulder to cuff, u round it with its seam on top."""
    c = curve(F["sho"][q] + (F["sho"][-q] - F["sho"][q]) * 0.05, F["sho"][q] * 0.5 + F["el"][q] * 0.5, F["el"][q], F["el"][q] * 0.5 + F["ha"][q] * 0.5, F["ha"][q] + unit(F["ha"][q] - F["el"][q]) * ext, k=nv)
    T = unit(np.gradient(c, axis=0))
    side = unit(np.cross(T, P(0, 0, 1)))
    up = np.cross(side, T)
    b, S = np.meshgrid(np.linspace(0, TAU, nu), np.linspace(0, 1, nv))
    r = r0 + (r1 - r0) * S
    low = ((1 - np.cos(b)) / 2) ** 1.6
    v = c[:, None] + side[:, None] * (np.sin(b) * r * (0.75 + 0.5 * S))[..., None] + up[:, None] * (np.cos(b) * r)[..., None]
    v = v - P(0, 0, 1) * (drop * S ** 1.9 * low)[..., None] + side[:, None] * (0.03 * np.sin(b * 7 + seed) * S * low)[..., None]
    v = v - T[:, None] * (0.35 * drop * S ** 3 * low)[..., None]
    pin = ((np.cos(b) > 0.86) | (S < 0.03)).astype(float)
    return v.reshape(-1, 3), grid_faces(nu, nv, False), np.stack([b / TAU, 1 - S], -1).reshape(-1, 2), pin.ravel()


def wear(who, M):
    F = FIG[who]
    s, W = F["s"], F["W"]
    bv, bf = body(who)
    hull = put(bv, bf, M["silk"], "body", sharp=None)
    blow = (s * 330, 70, 60)
    d = P(s * 1.0, 0.35, 0)
    kw = dict(gravity=0.42, mass=0.3, stiff=7, damp=2.0)
    skirt = ring_sheet(F, 3.74, 0.19, 0.17, 3.35, 170, 120, 0.62, 1 + s, d * 0.75, folds=15, amp=0.06)
    sv = drape([skirt], [hull], frames=48, wind=blow, gust=130, gap=0.02, tag="suns-skirt", **kw)[0]
    hang(skirt, sv, M["skirt"], "skirt")
    # The mantle: from shoulder to shoulder behind, open in front, a long train.
    mantle = ring_sheet(F, 4.50, 0.36, 0.20, 4.35, 170, 140, 0.72, 4 + s, d * 1.65 + P(0, 0.25, 0), a0=0.62, a1=TAU - 0.62, folds=11, amp=0.07)
    mv, mf, muv, pin = mantle
    v3 = mv.reshape(140, 170, 3)
    # It follows the slope of the shoulders.
    a = np.linspace(0.62, TAU - 0.62, 170)
    v3 = v3 - (P(0, 0, 1) * (0.06 * np.abs(np.sin(a)))[:, None])[None]
    mantle = v3.reshape(-1, 3), mf, muv, pin
    out = drape([mantle], [hull], frames=52, wind=(s * 420, 110, 75), gust=150, gap=0.05, tag="suns-mantle", **kw)[0]
    hang(mantle, out, M["mantle"], "mantle", thick=0.008)
    # Sleeves, two on each arm.
    parts, mats = [], []
    for q in (-1, 1):
        inner = q == -s
        parts.append(sleeve(F, q, 0.155, 0.20, 0.75 if inner else 1.55, 84, 84, -0.07, q))
        mats.append(M["sleeve"])
        parts.append(sleeve(F, q, 0.125, 0.14, 0.45 if inner else 1.05, 60, 70, -0.02, q + 5))
        mats.append(M["under"])
    out = drape(parts, [hull], frames=44, wind=(s * 240, 60, -20), gust=90, gap=0.012, tag="suns-sleeve", gravity=0.6, mass=0.3, stiff=6)
    for p, v, m in zip(parts, out, mats):
        hang(p, v, m, "sleeve", thick=0.004)
    # The shoulder cape and the stole over it.
    nu, nv = 220, 44
    a, S = np.meshgrid(np.linspace(-PI * 1.02, PI * 1.02, nu), np.linspace(0, 1, nv))
    r = 0.13 + 0.62 * S
    v = np.stack([np.sin(a) * r * 1.15, -np.cos(a) * r * 0.95, 0.03 - 0.02 * S - 0.40 * S ** 1.5 + 0.0 * a + 0.008 * np.sin(a * 24)], -1) @ F["R"].T + F["neck"] - P(0, 0, 0.02)
    v = v + (0.006 * a[..., None]) * P(0, 0, 1)
    cape = (v.reshape(-1, 3), grid_faces(nu, nv, False), np.stack([a / (PI * 2.04) + 0.5, 1 - S], -1).reshape(-1, 2), (S.ravel() < 0.03).astype(float))
    arms = Solids()
    for q in (-1, 1):
        arms.limb(F["sho"][q], F["el"][q], 0.17, 0.17)
        arms.limb(W((0, 0, 4.36)), F["sho"][q], 0.2, 0.165)
    arms.limb(W((0, 0, 3.8)), W((0, 0, 4.3)), 0.2, 0.25)
    av, af = arms.melt(1.0, 0.04, 6000, lambda v, n: v)
    stop = put(av, af, None, "stop")
    out = drape([cape], [stop], frames=40, wind=(s * 90, 20, 0), gust=40, gap=0.02, tag="suns-cape", gravity=0.9, mass=0.4, stiff=9)[0]
    hang(cape, out, M["cape"], "cape", thick=0.008)
    bpy.data.objects.remove(stop)
    nu, nv = 22, 120
    U, S = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    prof = curve((-0.30, 4.50), (-0.37, 4.25), (-0.33, 3.95), (-0.255, 3.74), (-0.36, 3.3), (-0.50, 2.6), (-0.62, 1.7), k=nv) if False else np.stack([np.interp(np.linspace(4.52, 1.62, nv), [1.62, 2.6, 3.3, 3.74, 3.95, 4.25, 4.52], [-0.80, -0.62, -0.42, -0.25, -0.29, -0.30, -0.24]), np.linspace(4.52, 1.62, nv)], 1)
    v = np.stack([U * 0.13 * (1 + 0.45 * S), prof[:, 0][:, None] + 0.05 * U ** 2, np.broadcast_to(prof[:, 1][:, None], U.shape)], -1) @ F["R"].T + F["T"]
    st = (v.reshape(-1, 3), grid_faces(nu, nv, False), np.stack([U * 0.5 + 0.5, 1 - S], -1).reshape(-1, 2), (S.ravel() < 0.275).astype(float))
    out = drape([st], [hull], frames=40, wind=(s * 260, -40, 60), gust=60, gap=0.03, tag="suns-stole", **kw)[0]
    hang(st, out, M["stole"], "stole", thick=0.01)
    # Sash and its plates.
    R = F["R"]
    for k in range(3):
        plate(W((0, -0.01, 3.86 - 0.075 * k)), (0.215 - 0.012 * k, 0.195 - 0.01 * k, 0.14), (-PI, PI), (-0.36, 0.36), METAL[who], R, thick=0.012, flare=0.008, roll=0.008, gild=0.014, nu=150, nv=20, seed=3 + k, dent=0.003, motif=lambda U, V: smooth(np.cos(U * TAU * 26), 0.3, 0.6) * smooth(V, 0.3, 0.35) * (1 - smooth(V, 0.65, 0.7)), relief=0.006)
    plate(W((0, -0.225, 3.80)), (0.115, 0.04, 0.115), (-1.45, 1.45), (-1.35, 1.35), METAL[who], R, thick=0.012, roll=0.012, gild=0.018, nu=120, nv=110, seed=9, dent=0.002, motif=lambda U, V: sun_sign((U - 0.5) * 2, (V - 0.5) * 2, 0.85), relief=0.012)
    # Veils from under the hood, on the wind.
    parts = []
    for i, (q, z, L) in enumerate(((s * 0.5, 0.20, 3.0), (s * 0.15, 0.02, 2.5), (s * 0.9, -0.12, 2.8))):
        c = F["head"] + F["Rh"] @ P(0, 0.30, z)
        top = [c + P(s * 0.02, 0.02, 0.16), c + P(s * 0.10, 0.06, 0), c + P(s * 0.02, 0.05, -0.18)]
        parts.append(sheet(top, lambda U, S, L=L, i=i: np.stack([s * S * L * 0.80 + 0 * U, (0.35 + 0.1 * i) * S * L * 0.5 + 0.07 * np.sin(U * 9 + S * 7 + i) * S, (0.05 - 0.22 * i) * L * S + (0.5 - U) * S * 0.55], -1), 34, 110))
    out = drape(parts, frames=46, wind=(s * 360, 60, 95), gust=170, stiff=4, mass=0.22, gravity=0.3, tag="suns-veil")
    for p, v in zip(parts, out):
        hang(p, v, M["veil"], "veil")
    return sv


def hand(who, q, z, palm, curl, spread, thumb=0.0, seed=1):
    """Long, separate fingers. curl: bend of each finger's joints, index first; spread: how far they fan."""
    F = FIG[who]
    R = frame(z, palm)
    at = F["ha"][q]
    side = 1 if q < 0 else -1  # the thumb's side: a right hand (local -x) has it at +x
    L = 0.50
    s = Solids()
    w = lambda p: at + R @ np.asarray(p, float)
    s.limb(w((0, 0, -0.10)), w((0, 0, 0.0)), 0.040, 0.034)
    tips = []
    for i, (kx, kz, ln) in enumerate(((0.058, 0.185, 0.94), (0.020, 0.196, 1.05), (-0.019, 0.188, 0.98), (-0.054, 0.170, 0.78))):
        k = P(side * kx, 0, kz)
        s.limb(w((side * kx * 0.45, 0, 0.0)), w(k), 0.031, 0.023)
        fan = side * spread * (1.4 - i) * 0.5
        a = curl[i] * 0.5
        p = k
        for j, (sl, r0, r1) in enumerate(((0.44, 0.0215, 0.0175), (0.31, 0.0175, 0.0145), (0.25, 0.0145, 0.009))):
            d = P(math.sin(fan) * math.cos(a), -math.sin(a), math.cos(fan) * math.cos(a))
            e = p + d * ln * L * 0.62 * sl
            s.limb(w(p), w(e), r0, r1, 14)
            last, p = p, e
            a += curl[i] * (0.9 if j == 0 else 0.6)
        tips.append((w(last), w(p)))
    b = P(side * 0.032, -0.006, 0.035)
    k = b + unit(P(side * 0.85, -0.35 - thumb, 0.75)) * 0.105
    m = k + unit(P(side * 0.55, -0.35 - thumb, 0.95)) * 0.082
    e = m + unit(P(side * 0.28, -0.30 - thumb, 1.0)) * 0.066
    s.limb(w(b), w(k), 0.034, 0.024)
    s.limb(w(k), w(m), 0.023, 0.018)
    s.limb(w(m), w(e), 0.018, 0.010)
    tips.append((w(m), w(e)))
    if who == "him":
        mat, tone = SKIN_HIM, lambda v, n: np.ones((len(v), 3))
    else:
        mat, tone = SKIN_HER, lambda v, n: np.ones((len(v), 3))
    K.melted(s, 0.0055, 42000, lambda v, n: v + n * (0.0012 * fbm(v * 30, 1.0, 3, seed))[:, None], mat, "hand", tone=tone)
    for a, e in tips:  # gilded nails like thorns, with a ring below them
        d = unit(e - a)
        tube([a + (e - a) * 0.45, a + (e - a) * 0.8, e + d * 0.02, e + d * 0.075], [0.0165, 0.0155, 0.0115, 0.001], METAL[who], 14, gilded=1)
        tube([a + (e - a) * 0.40, a + (e - a) * 0.50], 0.019, METAL[who], 14, gilded=1)
    u = np.linspace(0, TAU, 30)
    for h, r in ((-0.045, 0.043), (-0.075, 0.046)):
        tube([w((r * math.cos(x), r * math.sin(x), h)) for x in u], 0.008, METAL[who], 8, gilded=1)
    return tips, R


def char_skin():
    """His hands: burnt black, with fire under the skin."""
    m, g, b, _ = K._mat("charskin")
    p = K._where(g)
    n = g.noise(p, 14.0, 5, 0.4)
    c = g.voronoi(g.vec("ADD", p, g.scale(g.join(n, n, n), 0.05)), 17.0, "DISTANCE_TO_EDGE")
    k = (1.0 - c.step(0.01, 0.07)) * n.step(0.40, 0.58)
    g.put(b.inputs["Base Color"], g.mix((0.035, 0.024, 0.022), (0.012, 0.008, 0.008), n))
    b.inputs["Roughness"].default_value = 0.42
    b.inputs["Emission Color"].default_value = (1.0, 0.17, 0.015, 1)
    g.put(b.inputs["Emission Strength"], k * 9.0)
    K._bump(g, b, c.step(0.0, 0.1) * 0.6 + n * 0.4, 0.5, 0.01)
    return m


SKIN_HIM = char_skin()
SKIN_HER = K.plain("frostskin", 0xC9DCEB, 0.3, Subsurface_Weight=0.35, Coat_Weight=0.5)


# ---------------------------------------------------------------- crystals, flames, sparks


def spikes(base, dirs, L, r, mat, sides=6, name="spikes", rings=((0, 1), (0.68, 0.86), (1, 0.03)), seed=0, tone=1.0, squash=0.75):
    """Many pointed crystals at once."""
    base, dirs = np.asarray(base, float), unit(dirs)
    n = len(base)
    if n == 0:
        return
    rnd = np.random.default_rng(seed)
    L, r = np.broadcast_to(L, n), np.broadcast_to(r, n)
    X = unit(np.cross(dirs, unit(rnd.normal(size=(n, 3)))))
    Y = np.cross(dirs, X)
    a = np.linspace(0, TAU, sides, endpoint=False)
    k = len(rings)
    wob = 1 + rnd.uniform(-0.22, 0.22, (n, 1, sides))
    v = np.zeros((n, k, sides, 3))
    for j, (t, w) in enumerate(rings):
        c = base + dirs * (L * t)[:, None]
        o = (np.cos(a)[None, :, None] * X[:, None] + squash * np.sin(a)[None, :, None] * Y[:, None]) * (r[:, None] * w * wob[:, 0])[..., None]
        v[:, j] = c[:, None] + o + (dirs[:, None] * (rnd.uniform(-0.08, 0.08, (n, sides)) * L[:, None] * (0 < t < 1))[..., None])
    f = grid_faces(sides, k, True)
    f = (np.arange(n)[:, None, None] * k * sides + f[None]).reshape(-1, 4)
    cap = (np.arange(n)[:, None] * k * sides + (k - 1) * sides + np.arange(sides)[None])
    return put(v.reshape(-1, 3), [f, cap], mat, name, sharp=15 if sides < 9 else 50, col=np.full((n * k * sides, 3), tone))


FX = []


def flames(items, name="flame"):
    """items: (path (k,3), width (k,), side vector or None, twist, seed, heat). Each becomes crossed, twisting sheets."""
    V, Fs, UV, C, base = [], [], [], [], 0
    nu = 9
    for path, width, twist, seed, heat, sheets in items:
        path = np.asarray(path, float)
        k = len(path)
        T = unit(np.gradient(path, axis=0))
        ref = P(0.11, -0.97, 0.2) if abs(T[:, 1]).mean() < 0.8 else P(0.9, 0.1, 0.4)
        X = unit(np.cross(T, ref))
        Y = np.cross(T, X)
        L = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
        t = np.linspace(0, 1, k)
        for j in range(sheets):
            a = j * PI / sheets + twist * t + seed * 9
            # Broadside to the eye more often than not.
            d = np.cos(a)[:, None] * X + np.sin(a)[:, None] * Y
            u = np.linspace(-1, 1, nu)
            cup = 0.25 * (1 - u ** 2)
            o = np.cross(d, T)
            w = np.asarray(width)[:, None, None]
            v = path[:, None] + d[:, None] * (u[None, :, None] * w) + o[:, None] * (cup[None, :, None] * w)
            v = v + (0.35 * w) * np.stack([fbm(v * 1.0 + seed * 3 + j, 1.1 / max(np.max(width), 0.05) ** 0.6, 3, 5 + m) for m in range(3)], -1) * t[:, None, None]
            V.append(v.reshape(-1, 3))
            Fs.append(grid_faces(nu, k, False) + base)
            UV.append(np.stack([np.tile(u * 0.5 + 0.5, k), np.repeat(t, nu)], -1))
            C.append(np.tile(((seed * 0.137 + j * 0.31) % 1, heat, L / max(np.max(width) * 2, 0.02)), (k * nu, 1)))
            base += k * nu
    ob = put(np.concatenate(V), np.concatenate(Fs), FIRE, name, uv=np.concatenate(UV), col=np.concatenate(C), sharp=None)
    fx(ob)
    return ob


def fx(ob):
    """Fire and dust cast no light or shadow of their own, and the fog looks through them."""
    ob.visible_shadow = ob.visible_diffuse = False
    ob["fx"] = True
    FX.append(ob)
    return ob


def tongue(rnd, at, h, w, lean=(0, 0), sheets=3, heat=0.5):
    k = 26
    t = np.linspace(0, 1, k)
    ph = rnd.uniform(0, 6, 2)
    sway = h * 0.13
    path = np.stack([at[0] + lean[0] * h * t ** 1.5 + sway * t * np.sin(t * 5 + ph[0]), at[1] + lean[1] * h * t ** 1.5 + sway * t * np.sin(t * 4 + ph[1]), at[2] + h * t], -1)
    return path, w * (0.55 + 0.65 * np.sin(np.clip(t * 1.25 + 0.12, 0, 1) * PI)) * (1 - 0.55 * t), rnd.uniform(-1.6, 1.6), rnd.uniform(0, 7), heat, sheets


def shard():
    """The stolen piece: one jagged crystal, split; his half cracks with fire, hers is rimed."""
    rnd = np.random.default_rng(14)
    import bmesh

    def hull(pts):
        bm = bmesh.new()
        for p in pts:
            bm.verts.new(p)
        r = bmesh.ops.convex_hull(bm, input=bm.verts[:])
        bmesh.ops.delete(bm, geom=[g for g in r["geom_interior"] if isinstance(g, bmesh.types.BMVert)], context="VERTS")
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=5, use_grid_fill=True)
        bm.verts.ensure_lookup_table()
        v = np.array([x.co[:] for x in bm.verts])
        f = np.array([[x.index for x in p.verts] for p in bm.faces])
        bm.free()
        return v, f

    m, g, b, _ = K._mat("firestone")
    p = Sock(g, g._one("ShaderNodeNewGeometry").outputs["Position"])
    n = g.noise(p, 8.0, 5, 0.5)
    c = g.voronoi(g.vec("ADD", p, g.scale(g.join(n, n, n), 0.12)), 8.0, "DISTANCE_TO_EDGE")
    k = 1.0 - c.step(0.01, 0.09)
    g.put(b.inputs["Base Color"], g.mix((0.05, 0.018, 0.01), (0.16, 0.05, 0.02), n))
    b.inputs["Roughness"].default_value = 0.22
    g.put(b.inputs["Emission Color"], g.mix((1.0, 0.22, 0.02), (1.0, 0.62, 0.2), k))
    g.put(b.inputs["Emission Strength"], k * 6.0 + n.step(0.4, 0.8) * 0.9)
    K._bump(g, b, n + c, 0.5, 0.02)
    core = K.glow("core", 0xFFD58A, 3.2)
    for s, mat in ((-1, m), (1, ICE_SHARD)):
        pts = []
        for z, r in ((-0.50, 0.012), (-0.34, 0.08), (-0.12, 0.17), (0.08, 0.19), (0.25, 0.14), (0.42, 0.07), (0.60 if s > 0 else 0.52, 0.01)):
            for a in np.linspace(-1.45, 1.45, 5):
                pts.append((s * (0.022 + abs(math.cos(a)) * r * rnd.uniform(0.75, 1.2)), math.sin(a) * r * 0.85, z + rnd.uniform(-0.05, 0.05)))
        v, f = hull(pts)
        n_ = K.stone.normals(v, f)
        v = v + n_ * (0.012 * ridged(v, 5.0, 4, 3 + s))[:, None] - n_ * 0.008
        put(v, f, mat, "shard", SHARD + P(s * 0.012, 0, 0.02 * s), rot(0.05, s * 0.05, 0.15), sharp=18).visible_shadow = False
    v, f = hull([(rnd.uniform(-1, 1) * 0.03, math.sin(a) * r, z) for z, r in ((-0.44, 0.01), (-0.15, 0.15), (0.1, 0.17), (0.3, 0.1), (0.5, 0.01)) for a in np.linspace(0, TAU, 7)])
    fx(put(v, f, core, "core", SHARD, rot(0.05, 0, 0.15), sharp=20))
    # Splinters that never fell away.
    q, d, L = [], [], []
    for i in range(26):
        a, z = rnd.uniform(0, TAU), rnd.uniform(-0.45, 0.6)
        r = rnd.uniform(0.26, 0.46)
        q.append(SHARD + P(r * math.cos(a), r * math.sin(a) * 0.8, z))
        d.append(P(rnd.normal() * 0.4, rnd.normal() * 0.4, 1))
        L.append(rnd.uniform(0.03, 0.12))
    q, d, L = map(np.array, (q, d, L))
    dbl = ((0, 0.05), (0.45, 1), (1, 0.05))
    for hot in (True, False):
        k = (q[:, 0] < 0) == hot
        ob = spikes(q[k], d[k], L[k], L[k] * 0.24, m if hot else ICE_SHARD, 5, rings=dbl, seed=int(hot))
        ob.visible_shadow = False
    items = []
    for i in range(9):
        a = rnd.uniform(1.8, 4.4)
        at = SHARD + P(0.15 * math.cos(a) - 0.03, 0.15 * math.sin(a), rnd.uniform(-0.35, 0.25))
        items.append(tongue(rnd, at, rnd.uniform(0.35, 0.7), rnd.uniform(0.035, 0.07), (-0.35, 0), 2, 0.75))
    flames(items, "shardfire")


ICE_SHARD = ice("iceshard", 0x8CC6F2, 0.5, 0.35, 0.35)


def sector(c, R, r0, r1, a0, a1, mat, thick=0.03, relief=None, jag=0.0, seed=0, na=None, nr=30, bow=0.0, cut=None):
    """A flat ring or part of one, standing in the xz plane of R, worked on its face (-y). a from the top (+z) toward +x."""
    na = na or max(24, int((a1 - a0) * 110))
    U, V = np.meshgrid(np.linspace(0, 1, na), np.linspace(0, 1, nr))
    A = a0 + (a1 - a0) * U
    if jag:
        j = jag * (fbm(np.stack([V * 2, V * 0, V * 0 + seed], -1), 2.0, 4, seed) + 0.4 * fbm(np.stack([V * 9, V * 0, V * 0 + seed], -1), 2.0, 2, seed + 1))
        A = A + j * (np.exp(-U * 30) + np.exp(-(1 - U) * 30))
    r = r0 + (r1 - r0) * V
    e = np.minimum(np.minimum(V, 1 - V) * (r1 - r0), 9)
    rim = 1 - smooth(e, 0.10 * (r1 - r0), 0.14 * (r1 - r0))
    h = thick * 0.5 + 0.35 * thick * rim + bow * np.sin(V * PI)
    if relief is not None:
        h = h + thick * 0.6 * np.clip(relief(U, V, A, r), 0, 1)
    h = h + 0.05 * thick * fbm(np.stack([r * np.sin(A), r * np.cos(A), r * 0], -1), 3.0 / (r1 - r0) * 0.3, 4, seed)
    f3 = np.stack([r * np.sin(A), -h, r * np.cos(A)], -1).reshape(-1, 3)
    b3 = np.stack([r * np.sin(A), r * 0 + thick * 0.5, r * np.cos(A)], -1).reshape(-1, 3)
    N = na * nr
    f = grid_faces(na, nr, False)
    ring = np.concatenate([np.arange(na), np.arange(1, nr) * na + na - 1, (nr - 1) * na + np.arange(na - 2, -1, -1), np.arange(nr - 2, 0, -1) * na])
    nx = np.roll(ring, -1)
    f = np.concatenate([f, f[:, ::-1] + N, np.stack([nx, ring, ring + N, nx + N], 1)])
    m = np.zeros((2 * N, 3))
    m[:, 0] = 1
    m[:N, 1] = np.exp(-e / (0.03 * (r1 - r0))).ravel()
    return put(np.concatenate([f3, b3]), f, mat, "sector", c, R, mask=m, fix=True)


def halo(who):
    """Half of one great golden sun behind each head; between the halves runs the break."""
    F = FIG[who]
    s = F["s"]
    c = SUN_AT + P(s * 0.05, 0.02 * s, 0.05 if s < 0 else -0.05)
    R = rot(0, s * 0.035, 0) @ rot(0.05, 0, 0)
    mat = METAL[who]
    lo, hi = (0.03, PI - 0.05)
    a0, a1 = (lo, hi) if s > 0 else (-hi, -lo)
    vine = lambda U, V, A, r: scroll(A * 1.05, (V - 0.5) * 0.17, 0.16, 0.15)
    sector(c, R, 0.94, 1.12, a0, a1, mat, 0.035, vine, 0.10, 3 + s, na=900, nr=60)
    sector(c, R, 0.80, 0.845, a0, a1, mat, 0.025, lambda U, V, A, r: smooth(np.cos(A * 90), 0.2, 0.5) * (np.abs(V - 0.5) < 0.25), 0.10, 5 + s, na=700, nr=16)
    sector(c, R, 1.17, 1.20, a0, a1, mat, 0.03, None, 0.08, 7 + s, na=300, nr=10)
    # Spokes hold the rings; small roundels sit where they cross.
    n = 9
    for i in range(n):
        a = a0 + (a1 - a0) * (i + 0.5) / n
        d = R @ P(math.sin(a), 0, math.cos(a))
        tube([c + d * 0.62, c + d * 0.96], [0.006, 0.012], mat, 8, gilded=1)
        K.studs([c + d * 0.82 - R @ P(0, 0.02, 0)], 0.036, mat)
        K.studs([c + d * 0.62], 0.02, mat)
    # Rays: a straight blade, then a flame, by turns, and thin ones between; some broken near the crack.
    V_, F_, M_, base = [], [], [], 0
    m = 13
    rnd = np.random.default_rng(5 + s)
    for i in range(m * 2):
        u = (i + 0.5) / (m * 2)
        a = a0 + (a1 - a0) * u
        kind = i % 4
        L, w = {0: (0.80, 0.075), 2: (0.62, 0.070)}.get(kind, (0.30, 0.026))
        L *= 1 + 0.10 * math.sin(u * PI)
        edge = min(u, 1 - u)
        broken = edge < 0.05 or rnd.random() < 0.10
        k = 40
        t = np.linspace(0, 1, k)
        wav = (0.055 * np.sin(t * 11) * t ** 0.6) if kind == 2 else 0 * t
        half = w * (1 - t) ** 0.8 * (1 + (0.35 * np.sin(np.clip(t * 3, 0, 1) * PI) if kind == 2 else 0)) + 0.0015
        end = 0.45 + 0.2 * rnd.random() if broken else 1.0
        keep_ = t <= end
        d, o, y = P(math.sin(a), 0, math.cos(a)), P(math.cos(a), 0, -math.sin(a)), P(0, -1, 0)
        mid = d * (1.205 + L * t)[:, None] + o * wav[:, None]
        row = np.stack([mid - o * half[:, None], mid + y * (0.022 * (half / w) ** 0.7 + 0.003)[:, None], mid + o * half[:, None], mid - y * 0.008], 1)[keep_]
        kk = len(row)
        V_.append(row.reshape(-1, 3))
        F_.append(grid_faces(4, kk, True) + base)
        base += kk * 4
        mm = np.zeros((kk * 4, 3))
        mm[:, 0] = 1
        mm[1::4, 1] = 0.7
        M_.append(mm)
    put(np.concatenate(V_), np.concatenate(F_), mat, "rays", c, R, mask=np.concatenate(M_), sharp=20, fix=True)
    if s > 0:  # frost has taken hers
        a = rnd.uniform(a0, a1, 420)
        r = rnd.choice([0.94, 1.12, 1.2, 0.845], 420) + rnd.uniform(0, 0.02, 420)
        b = np.stack([r * np.sin(a), rnd.uniform(-0.03, 0.01, 420), r * np.cos(a)], -1) @ R.T + c
        d = np.stack([np.sin(a) * 0.5 + rnd.normal(0, 0.4, 420), rnd.normal(-0.3, 0.4, 420), np.cos(a) * 0.4 - 0.5 + rnd.normal(0, 0.3, 420)], -1)
        spikes(b, d, rnd.uniform(0.02, 0.10, 420), rnd.uniform(0.004, 0.012, 420), ICE, 6, seed=3)


def commands():
    """What their free hands do: ribbons of flame, a crown of ice."""
    rnd = np.random.default_rng(31)
    h = FIG["him"]["ha"][-1] + P(-0.12, -0.12, 0.28)
    items = []
    for i in range(4):
        ph = i * TAU / 4 + 0.6
        k = 90
        t = np.linspace(0, 1, k)
        # A slow coil that opens as it climbs, then streams out over his side of the hall.
        rad = 0.16 + 0.75 * t ** 1.1
        turns = ph + t * (5.2 + 0.5 * i)
        cx = h[0] - 0.3 * t - (1.9 + 0.5 * i) * t ** 2.2
        path = np.stack([cx + rad * np.cos(turns), h[1] + 0.3 * t + rad * 0.65 * np.sin(turns), h[2] + (1.75 - 0.42 * i) * t ** 1.05 - 0.05], -1)
        items.append((path, (0.055 + 0.15 * np.sin(np.clip(t * 1.1, 0, 1) * PI) ** 0.8) * (1 - 0.3 * t), 4.0 + i, 1.3 + i * 0.77, 0.62, 2))
    for i in range(10):
        a = rnd.uniform(0, TAU)
        items.append(tongue(rnd, h + P(0.05 * math.cos(a), 0.05 * math.sin(a), -0.1 + 0.05 * rnd.random()), rnd.uniform(0.35, 0.8), rnd.uniform(0.04, 0.08), (rnd.uniform(-0.5, 0.1), 0), 2, 0.8))
    flames(items, "ribbons")
    c = FIG["her"]["ha"][1] + P(0.30, -0.16, 0.42)
    b, d, L, r = [], [], [], []
    for i in range(13):
        a = i / 13 * TAU + 0.1
        big = i % 2 == 0
        o = P(math.cos(a), math.sin(a) * 0.9, 0)
        l = (0.72 if big else 0.42) * rnd.uniform(0.85, 1.15)
        b.append(c + o * (0.33 if big else 0.36) + P(0, 0, -0.02 if big else 0.02) - P(0, 0, 0.16 * l / 0.7))
        d.append(o * 0.42 + P(0, 0, 1) + rnd.normal(0, 0.03, 3))
        L.append(l)
        r.append(0.062 if big else 0.042)
    spikes(np.array(b), np.array(d), np.array(L), np.array(r), ICE_SHARD, 6, "crown", ((0, 0.03), (0.22, 0.9), (0.55, 1), (1, 0.02)), 4)
    n = 90
    a, rr = rnd.uniform(0, TAU, n), rnd.uniform(0.15, 0.85, n)
    b = c + np.stack([rr * np.cos(a), rr * np.sin(a), rnd.uniform(-0.3, 1.0, n)], -1)
    l = rnd.uniform(0.015, 0.075, n)
    spikes(b, rnd.normal(size=(n, 3)) + P(0, 0, 0.8), l, l * 0.25, ICE_SHARD, 5, rings=((0, 0.05), (0.45, 1), (1, 0.05)), seed=8)


def hems(sv_him, sv_her):
    """Fire licks along his hem, crystals stand on hers."""
    rnd = np.random.default_rng(77)
    pick = lambda name, who: [o for o in bpy.data.objects if o.name.startswith(name) and o.data.materials and o.data.materials[0].name.startswith(who)]
    items = []
    for o, nu, nv in [(o, 170, 120) for o in pick("skirt", "him")] + [(o, 170, 140) for o in pick("mantle", "him")] + [(o, 84, 84) for o in pick("sleeve", "himsleeve")]:
        a = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get("co", a)
        a = a.reshape(nv, nu, 3)
        for u in rnd.integers(0, nu, 26 if nu > 100 else 6):
            at = a[-1 - int(0.05 * nv * rnd.random()), u]
            items.append(tongue(rnd, at - P(0, 0, 0.05), rnd.uniform(0.16, 0.5), rnd.uniform(0.03, 0.075), (-0.5, 0.1), 2, 0.35))
    flames(items, "hemfire")
    B, D, L = [], [], []
    for o, nu, nv in [(o, 170, 120) for o in pick("skirt", "her")] + [(o, 170, 140) for o in pick("mantle", "her")] + [(o, 84, 84) for o in pick("sleeve", "hersleeve")]:
        a = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get("co", a)
        a = a.reshape(nv, nu, 3)
        n = 520 if nu > 100 else 200
        u, up = rnd.integers(0, nu, n), (rnd.random(n) ** 3 * 0.10 * nv).astype(int)
        q = a[-3 - up, u]
        t = unit(a[-3 - up, u] - a[-9 - up, u])
        B.append(q)
        D.append(t + rnd.normal(0, 0.42, (n, 3)) + P(0, 0, -0.25))
        L.append(rnd.uniform(0.02, 0.15, n) * (1 - 0.6 * up / (0.1 * nv)))
    B, D, L = np.concatenate(B), np.concatenate(D), np.concatenate(L)
    spikes(B - unit(D) * 0.01, D, L, L * rnd.uniform(0.09, 0.17, len(L)), ICE, 6, seed=5)


def sparks():
    """Embers on his side, snow on hers."""
    rnd = np.random.default_rng(9)
    hot = [K.glow("spark" + str(i), c, p) for i, (c, p) in enumerate(((0xFF7A1E, 9), (0xFFB95A, 14)))]
    cold = K.glow("snow", 0xCFE4FF, 0.85)
    for j in range(2):
        n = 420
        p = np.stack([-np.abs(rnd.normal(0, 4.2, n)) - 0.2, rnd.uniform(-9, 9, n), rnd.random(n) ** 1.4 * 9], -1)
        d = np.stack([rnd.normal(-0.6, 0.6, n), rnd.normal(0, 0.5, n), rnd.uniform(0.2, 1.2, n)], -1)
        l = rnd.uniform(0.012, 0.045, n)
        fx(spikes(p, d, l * rnd.choice([1, 1, 2.5], n), l * 0.24, hot[j], 5, rings=((0, 0.1), (0.5, 1), (1, 0.1)), seed=j))
    n = 1500
    p = np.stack([np.abs(rnd.normal(0, 4.6, n)) + 0.15, rnd.uniform(-9.5, 9, n), rnd.uniform(0, 10, n)], -1)
    l = rnd.uniform(0.010, 0.026, n)
    fx(spikes(p, rnd.normal(size=(n, 3)), l, l * 0.5, cold, 5, rings=((0, 0.3), (0.5, 1), (1, 0.3)), seed=4))


# ---------------------------------------------------------------- the hall

COLR, WALLR, COLH = 13.0, 16.5, 11.5
border = lambda y: 0.55 * fbm(np.stack([y * 0 + 3.3, y, y * 0], -1), 0.33, 4, 5) * np.clip(np.abs(y) / 3, 0.3, 1.6)


def stone_tone(p, own, seed, lo=0x4A433D, hi=0x978B7C):
    lo, hi = np.array(srgb(lo)), np.array(srgb(hi))
    return lo + (hi - lo) * np.clip(0.3 + 0.4 * own + 0.6 * fbm(p, 0.8, 5, seed), 0, 1)[..., None]


def floor():
    def patch(x, y, seed=2):
        X, Y = np.meshgrid(x, y)
        r, a = np.hypot(X, Y), np.arctan2(X, -Y)
        p = np.stack([X, Y, X * 0], -1)
        ring = np.floor(r / 0.92)
        cnt = np.maximum(np.floor(ring * 5.6 + 3), 6)
        k = a / TAU * cnt + 0.5 * (ring % 2)
        own = K.kit._hash(np.floor(k).astype(np.int64), ring.astype(np.int64), np.zeros(X.shape, np.int64), 3)
        e = np.minimum(np.minimum(k % 1, 1 - k % 1) * TAU / cnt * r, np.minimum(r / 0.92 % 1, 1 - r / 0.92 % 1) * 0.92)
        joint = 1 - smooth(e + 0.03 * fbm(p, 2.0, 3, 6), 0.0, 0.045)
        z = np.zeros(X.shape)
        for i, rr in enumerate((5.3, 4.8, 4.3)):
            z += 0.17 * (r < rr)
        worn = 0.03 * fbm(p, 1.2, 4, 8) - 0.05 * np.clip(ridged(p, 0.5, 4, 9) - 0.74, 0, 1) * 4
        # Stairs at the back, up to the gate of the inner temple.
        stair = np.clip(np.floor((Y - 7.4) / 0.42) + 1, 0, 12) * 0.19 * (np.abs(X) < 5.2)
        z = z + worn + 0.02 * (own - 0.5) - 0.035 * joint * (stair == 0) + stair
        # Inlay: two rings of brass and the rays of a sun between them, and the rays on the dais.
        g1 = np.maximum(line(r - 5.75, 0.045, 0.012), line(r - 8.1, 0.055, 0.012))
        q = (a / TAU * 24 + 0.5) % 1 - 0.5
        ray = (np.abs(q) * TAU / 24 * r < 0.34 * (8.0 - r) / 2.2) & (r > 5.85) & (r < 7.95) & (np.abs(q) * TAU / 24 * r > 0.34 * (8.0 - r) / 2.2 - 0.05)
        g1 = np.maximum(g1, ray) + line(r - 3.9, 0.04, 0.012) + line(r - 2.0, 0.03, 0.012)
        brass = np.clip(g1, 0, 1) * (stair == 0) * (1 - smooth(fbm(p, 0.7, 4, 12), 0.18, 0.3))
        # The break between fire and frost.
        d = X - border(Y)
        wide = 0.10 + 0.10 * np.clip(0.5 + fbm(p, 0.9, 3, 15), 0, 1)
        gap = np.exp(-((d / wide) ** 2)) * (stair == 0)
        z = z - 0.55 * gap + 0.05 * np.exp(-((np.abs(d) - 0.3) / 0.12) ** 2) * fbm(p, 2.5, 3, 4)
        hot = np.exp(-(((d + 0.10) / 0.10) ** 2)) * (d < 0.05) * (stair == 0) * 0.9
        cold = smooth(d, 0.03, 0.1) * np.exp(-np.maximum(d, 0) / (0.35 + 0.8 * np.clip(fbm(p, 0.9, 4, 21) + 0.2, 0, 1)))
        col = stone_tone(p, own, 3) * (1 - 0.5 * joint)[..., None]
        col = col * (1 - 0.8 * gap[..., None] * (d < 0.1)[..., None])
        return np.stack([X, Y, z], -1), col, np.stack([brass, hot, cold], -1)

    fine = K.arg("scale", 1.0, float) > 0.6
    nx, ny = (1300, 1350) if fine else (800, 840)
    s = np.linspace(-1, 1, nx)
    x = 17.2 * (0.42 * s + 0.58 * s ** 3)
    t = np.linspace(0, 1, ny)
    y = -14.5 + 32 * t
    v, c, m = patch(x, y)
    put(v.reshape(-1, 3), grid_faces(nx, ny, False), STONE, "floor", col=c.reshape(-1, 3), mask=m.reshape(-1, 3), sharp=None)
    return patch


def pillars():
    """Columns in a ring, some broken; a broken ring of stone upon them."""
    def one(h, seed, broken):
        n, k = 144, 190
        a, z = np.meshgrid(np.linspace(0, TAU, n, endpoint=False), np.linspace(0, h, k))
        t = z / COLH
        r = 0.78 * (1 - 0.14 * t)
        shaft = smooth(z, 1.05, 1.2) * (1 - smooth(z, COLH - 1.6, COLH - 1.45))
        r = r * (1 - 0.075 * np.abs(np.sin(a * 9)) ** 0.7 * shaft)
        r = r + 0.34 * (z < 0.42) + 0.22 * np.exp(-(((z - 0.62) / 0.16) ** 2)) + 0.10 * np.exp(-(((z - 0.95) / 0.10) ** 2))
        top = smooth(z, COLH - 1.45, COLH - 0.45)
        r = r + 0.52 * top ** 1.8 * (1 + 0.16 * np.cos(a * 8)) + 0.1 * np.exp(-(((z - (COLH - 1.55)) / 0.09) ** 2)) + 0.12 * (z > COLH - 0.4)
        q = np.stack([np.cos(a), np.sin(a), z * 0.7], -1)
        chip = np.clip(ridged(q + seed, 0.55, 4, seed) - 0.7, 0, 1) * 0.55 + 0.02 * fbm(q, 3.0, 3, seed)
        r = r - chip
        drum = np.abs((z / 1.9 + 0.5) % 1 - 0.5) * 1.9
        r = r - 0.03 * (1 - smooth(drum, 0.0, 0.035)) * shaft
        if broken:
            zz = h - 1.5 * np.clip(0.4 + 1.2 * fbm(np.stack([np.cos(a), np.sin(a), a * 0 + seed], -1), 0.9, 4, seed), 0, 1.4)
            z = np.minimum(z, zz)
        v = np.stack([r * np.cos(a), r * np.sin(a), z], -1).reshape(-1, 3)
        return K.mesh("column", v, [grid_faces(n, k, True), ((k - 1) * n + np.arange(n))[None]], col=(stone_tone(q * 1.5, 0.5, seed) * 0.95).reshape(-1, 3), sharp=45)

    whole = [one(COLH, i, False) for i in range(3)]
    for m in whole:
        m.materials.append(STONE)
    N = 16
    at = []
    for i in range(N):
        a = (i + 0.5) / N * TAU
        x, y = COLR * math.sin(a), COLR * math.cos(a) + 0.5
        if y < -8.5:
            continue
        cut = {1: 6.4, 13: 8.0, 4: 5.0}.get(i)
        me = one(cut, 20 + i, True) if cut else whole[i % 3]
        link(me, STONE, (x, y, 0), rot(0, 0, i * 1.3))
        at.append((x, y, cut or COLH))
    # The entablature they carry.
    na, nz = 900, 60
    a, z = np.meshgrid(np.linspace(0, TAU, na), np.linspace(0, 1, nz))
    prof = np.interp(z, [0, 0.02, 0.28, 0.3, 0.33, 0.62, 0.65, 0.8, 0.84, 1.0], [0, 0.0, 0.0, 0.08, 0.05, 0.05, 0.2, 0.28, 0.42, 0.42])
    q = np.stack([np.sin(a) * COLR, np.cos(a) * COLR, z * 2], -1)
    den = 0.10 * (np.cos(a * 180) > 0) * (np.abs(z - 0.7) < 0.05)
    tri = 0.05 * (np.cos(a * 96) > 0.3) * (z > 0.36) * (z < 0.6)
    chip = np.clip(ridged(q, 0.35, 4, 5) - 0.72, 0, 1) * 1.2
    rin = COLR - 0.75 - prof - den - tri + chip + 0.03 * fbm(q, 1.0, 3, 4)
    keep = fbm(np.stack([np.sin(a) * 2.2, np.cos(a) * 2.2, z * 0.35], -1), 0.8, 4, 17)[: nz - 1, : na - 1].ravel() > -0.17
    v = np.stack([rin * np.sin(a), rin * np.cos(a) + 0.5, COLH + z * 2.1], -1)
    f = grid_faces(na, nz, False)[keep]
    ob = put(v.reshape(-1, 3), f, STONE, "entablature", col=stone_tone(q, 0.4, 8).reshape(-1, 3), sharp=30)
    ob.modifiers.new("t", "SOLIDIFY").thickness = 1.2
    return at


def shell():
    """The round wall with its tall windows, and what is left of the dome."""
    na, nz = 1100, 200
    a, z = np.meshgrid(np.linspace(-2.2, 2.2, na), np.linspace(0, 14.2, nz))
    N = 16
    k = (a / TAU * N) % 1 - 0.5
    x = k * TAU / N * WALLR
    arch = np.where(z < 8.0, np.abs(x) - 1.25, np.hypot(x, z - 8.0) - 1.25)
    arch = np.maximum(arch, 2.6 - z)
    frame_ = np.exp(-(((arch - 0.28) / 0.13) ** 2)) * 0.22 + 0.10 * (np.abs(arch - 0.55) < 0.06)
    course = z / 0.85
    own = K.kit._hash(np.floor(a * WALLR / 1.7 + 0.5 * (np.floor(course) % 2)).astype(np.int64), np.floor(course).astype(np.int64), np.zeros(a.shape, np.int64), 2)
    jx = np.abs(((a * WALLR / 1.7 + 0.5 * (np.floor(course) % 2)) % 1) - 0.5)
    jy = np.abs(course % 1 - 0.5)
    joint = np.maximum(smooth(jx, 0.475, 0.5), smooth(jy, 0.46, 0.5))
    q = np.stack([np.sin(a) * WALLR, np.cos(a) * WALLR, z], -1)
    r = WALLR - frame_ + 0.04 * joint - 0.05 * own + 0.12 * fbm(q, 0.5, 4, 3) + 0.4 * np.clip(ridged(q, 0.22, 4, 6) - 0.74, 0, 1)
    v = np.stack([r * np.sin(a), r * np.cos(a) + 0.5, z], -1)
    ruin = 14.2 - 5.5 * smooth(fbm(np.stack([np.sin(a) * 3, np.cos(a) * 3, a * 0], -1), 0.5, 4, 12), 0.08, 0.4)
    hole = (arch < 0) | (z > ruin)
    keep = ~hole[: nz - 1, : na - 1].ravel()
    ob = put(v.reshape(-1, 3), grid_faces(na, nz, False)[keep], STONE, "wall", col=(stone_tone(q, own, 5, 0x3D3733, 0x7E7468) * (1 - 0.45 * joint)[..., None]).reshape(-1, 3), sharp=None)
    ob.modifiers.new("t", "SOLIDIFY").thickness = -0.7
    # The dome: coffers in rows, broken off along a ragged line; ribs run on into the open sky.
    na, ne = 900, 260
    a, e = np.meshgrid(np.linspace(-2.2, 2.2, na), np.linspace(0, 1.25, ne))
    k = (a / TAU * 32) % 1 - 0.5
    row = e / 0.155
    fr = np.maximum(np.abs(k) * 2, np.abs(row % 1 - 0.5) * 2)
    coffer = 0.32 * smooth(fr, 0.80, 0.72) + 0.2 * smooth(fr, 0.55, 0.5)
    q = np.stack([np.sin(a) * np.cos(e) * 6, np.cos(a) * np.cos(e) * 6, np.sin(e) * 6], -1)
    r = WALLR + coffer + 0.05 * fbm(q, 1.0, 4, 2)
    v = np.stack([r * np.cos(e) * np.sin(a), r * np.cos(e) * np.cos(a) + 0.5, 13.6 + r * np.sin(e) * 0.95], -1)
    edge = 0.36 + 0.52 * fbm(np.stack([np.sin(a) * 2.0, np.cos(a) * 2.0, a * 0], -1), 0.75, 5, 23) + 0.05 * fbm(q, 1.4, 3, 9) + 0.30 * smooth(np.abs(a), 0.35, 1.3)
    rib = (np.abs(((a / TAU * 16 + 0.5) % 1) - 0.5) < 0.045) & (e < edge + 0.30 + 0.35 * np.sin(np.floor(a / TAU * 16 + 0.5) * 2.4))
    keep = ((e < edge) | rib)[: ne - 1, : na - 1].ravel()
    ob = put(v.reshape(-1, 3), grid_faces(na, ne, False)[keep], STONE, "dome", col=stone_tone(q, 0.4, 7, 0x3D3733, 0x857A6C).reshape(-1, 3), sharp=None)
    ob.modifiers.new("t", "SOLIDIFY").thickness = -0.8


def armillary():
    """The great brass rings that once told the sun's road, broken and hanging."""
    c = P(0.0, 8.5, 12.6)
    marks = lambda U, V, A, r: smooth(np.cos(A * 180), 0.3, 0.6) * (V > 0.62) * (V < 0.84) + smooth(np.cos(A * 36), 0.90, 0.95) * (V > 0.2) * (V < 0.84)
    big = lambda R, r, w, a0, a1, s, th=0.28: sector(c, R, r, r + w, a0, a1, BRASS, th, marks, 0.05, s, na=int(500 * (a1 - a0) / TAU) + 200, nr=26)
    big(rot(0.25, 0, 0.12), 5.4, 0.55, -2.55, 2.75, 3)
    big(rot(0.6, -0.7, -0.4), 3.3, 0.3, 0.0, 4.4, 6)
    d = unit(P(0.32, 0.1, 1))
    tube([c - d * 5.9, c - d * 3, c + d * 3.2], [0.02, 0.10, 0.11], BRASS, 20, gilded=0.5)
    # The fallen piece leans on the stairs at the right.
    sector(P(6.6, 8.6, 1.4), rot(0.35, 0.5, -0.5), 3.2, 3.7, -1.3, 1.5, BRASS, 0.26, marks, 0.1, 8, na=400, nr=24)
    for x, y, L in ((-4.6, 6.0, 7), (4.9, 7.2, 6.4), (1.2, 9.5, 8)):
        n = 26
        for i in range(n):
            u = np.linspace(0, TAU, 13)
            o = P(1, 0, 0) if i % 2 else P(0, 1, 0)
            tube(P(x, y, 13.6 + i * L / n) + P(0, 0, 1) * (np.cos(u) * 0.20)[:, None] + o * (np.sin(u) * 0.10)[:, None], 0.032, BRASS, 6, seed=i)


def rubble(at):
    rnd = np.random.default_rng(6)
    bl = [K.block((1.2, 0.8, 0.6), i, 0.07) for i in range(6)]
    for m in bl:
        m.materials.append(STONE)
    n = 0
    while n < 150:
        a, r = rnd.uniform(-2.3, 2.3), rnd.uniform(6.0, 15.5)
        x, y = r * math.sin(a), r * math.cos(a)
        if abs(x) < 5.6 and y > 6.5 or abs(x) < 2.4:
            continue
        n += 1
        k = rnd.uniform(0.12, 0.45) if rnd.random() < 0.72 else rnd.uniform(0.6, 1.4)
        link(bl[n % 6], None, (x, y, 0.16 * k), rot(rnd.uniform(-0.5, 0.5), rnd.uniform(-0.6, 0.6), rnd.uniform(0, 6)), (k, k * rnd.uniform(0.7, 1.2), k))
    # Fallen drums of the broken columns.
    for x, y, tz in ((-8.8, 7.0, 0.5), (8.4, 4.4, 2.2), (9.8, 6.3, 0.9)):
        K.lathe([(0.02, -0.9), (0.70, -0.9), (0.74, -0.8), (0.72, 0.0), (0.74, 0.8), (0.70, 0.92), (0.02, 0.95)], STONE, (x, y, 0.72), rot(PI / 2, 0, tz), sides=144, smoothing=60, shape=lambda a, z, r: r * (1 - 0.07 * np.abs(np.sin(a * 9)) ** 0.7), dent=0.05, tone=0.25)


def winter(at, patch):
    """Ice climbs the columns, hangs from the ledges and stands along the break."""
    rnd = np.random.default_rng(41)
    for x, y, h in at:
        if x < 0.5:
            continue
        n, k = 120, 170
        hh = min(h, 11.0)
        a, z = np.meshgrid(np.linspace(0, TAU, n, endpoint=False), np.linspace(0, hh, k))
        q = np.stack([np.cos(a) + x, np.sin(a) + y, z * 0.28], -1)
        g = fbm(q, 0.8, 5, 3)
        r = 0.78 * (1 - 0.14 * z / COLH) + 0.42 * (g + 0.18 - 0.05 * z / hh) + 0.10 * np.abs(np.sin(a * 11 + 3 * fbm(q, 0.7, 3, 4))) * (g > -0.1) + 0.7 * np.exp(-z / 0.7) + 0.5 * smooth(z, hh - 1.6, hh - 0.2)
        put(np.stack([x + r * np.cos(a), y + r * np.sin(a), z], -1).reshape(-1, 3), grid_faces(n, k, True), RIME, "sheath", sharp=None)
    # Icicles under the entablature and the capitals.
    n = 900
    a = rnd.uniform(0.02, 2.2, n)
    clump = fbm(np.stack([a * 9, a * 0, a * 0], -1), 1.0, 3, 2)
    a, clump = a[clump > -0.12], clump[clump > -0.12]
    n = len(a)
    r = COLR - rnd.uniform(0.72, 0.95, n)
    L = (0.25 + 2.0 * np.clip(clump + 0.12, 0, 1) ** 1.0) * rnd.uniform(0.4, 1.4, n)
    spikes(np.stack([r * np.sin(a), r * np.cos(a) + 0.5, np.full(n, COLH + 0.05)], -1), np.stack([rnd.normal(0, 0.03, n), rnd.normal(0, 0.03, n), -np.ones(n)], -1), L, 0.03 + 0.045 * L, ICE, 9, "icicles", ((0, 1), (0.25, 0.62), (0.6, 0.3), (1, 0.03)), 2)
    # Crystals along the break and in drifts at the foot of the stairs.
    B, D, L, r = [], [], [], []
    for y in np.concatenate([rnd.uniform(-11, 7.0, 190), rnd.uniform(-3, 5, 80)]):
        x = float(border(np.array([y]))[0]) + 0.16 + abs(rnd.normal(0, 0.22))
        if math.hypot(x, y) < 1.0:
            continue
        l = rnd.uniform(0.08, 0.34) * (1.9 if rnd.random() < 0.16 else 1)
        rr = math.hypot(x, y)
        B.append((x, y, 0.17 * sum(rr < q for q in (5.3, 4.8, 4.3)) - 0.06))
        D.append((rnd.uniform(-0.15, 0.75), rnd.normal(0, 0.4), 1))
        L.append(l)
    for cx, cy, m, big in ((5.6, 6.2, 60, 1.5), (9.5, 1.0, 70, 1.9), (6.8, -4.6, 40, 0.8), (3.3, 5.6, 34, 0.9), (11, 6, 60, 2.2)):
        for _ in range(m):
            dx, dy = rnd.normal(0, 0.55 * big ** 0.5, 2)
            f = math.exp(-(dx * dx + dy * dy) / big)
            B.append((cx + dx, cy + dy, -0.05))
            D.append((dx * 0.8, dy * 0.8, 1))
            L.append(big * f * rnd.uniform(0.3, 1.0) + 0.08)
    L = np.array(L)
    spikes(np.array(B), np.array(D), L, 0.02 + L * rnd.uniform(0.08, 0.15, len(L)), ICE, 6, "crystals", seed=6)


def burning(at):
    rnd = np.random.default_rng(52)
    items = []
    spots = [(-9.5, 6.0, 3.4, 9), (-6.6, 8.6, 2.8, 8), (-11.5, 1.5, 3.2, 8), (-7.4, 3.4, 1.4, 6), (-4.0, 6.4, 1.3, 5), (-6.2, -3.6, 0.8, 5), (-9.0, -2.0, 1.6, 6), (-12.5, 9.5, 5.0, 8), (-3.2, 11.0, 2.0, 6)]
    for x, y, h, n in spots:
        z0 = 0.0 if not (abs(x) < 5.2 and y > 7.4) else 1.8
        for _ in range(n):
            hh = h * rnd.uniform(0.45, 1.15)
            items.append(tongue(rnd, (x + rnd.normal(0, 0.30 * h ** 0.7), y + rnd.normal(0, 0.25 * h ** 0.7), z0 - 0.05), hh, hh * rnd.uniform(0.13, 0.22), (rnd.uniform(-0.25, 0.1), 0), 2, 0.45))
    for y in rnd.uniform(-10, 6.5, 34):  # along the break
        x = float(border(np.array([y]))[0]) - 0.10 - abs(rnd.normal(0, 0.05))
        rr = math.hypot(x, y)
        items.append(tongue(rnd, (x, y, 0.17 * sum(rr < q for q in (5.3, 4.8, 4.3)) - 0.15), rnd.uniform(0.2, 0.6), rnd.uniform(0.04, 0.09), (-0.2, 0), 2, 0.5))
    for x, y, h in at:  # up the columns
        if x > -1:
            continue
        for _ in range(5):
            a = rnd.uniform(0, TAU)
            hh = rnd.uniform(1.2, 3.4)
            items.append(tongue(rnd, (x + 0.8 * math.cos(a), y - abs(0.8 * math.sin(a)), rnd.uniform(0, h * 0.5)), hh, hh * 0.13, (0, 0), 2, 0.35))
    flames(items, "hallfire")
    for x, y, h, n in spots[:5] + spots[6:8]:
        K.lamp("POINT", (x + 0.3, y - 0.9, 0.7 + h * 0.4), (0, 0, 0), 190 * h ** 1.3, 0xFF7626, 0.5)


# ---------------------------------------------------------------- the picture


def staff(at, wood, old):
    b = P(*at)
    d = unit(P(0.1, 0.02, 1))
    tube([b - d * 1.15, b + d * 0.75], 0.018, wood, 10, tone=0.7)
    a = np.linspace(-0.6, 4.4, 30)
    c = b + d * 0.93
    tube([c + P(0.13 * math.cos(t), 0, 0.17 * math.sin(t)) for t in a], np.linspace(0.02, 0.008, 30), old, 8, gilded=1)
    K.studs([c], 0.05, K.glow("orb", 0xE8D8FF, 6), 0)


def build():
    parts = K.arg("only")
    if VIEW == "mask":
        for w in FIG:
            face(w)
        return
    M = cloths()
    K.say("painted")
    sk = {}
    for w in FIG:
        face(w)
        hood(w, M[w])
        collar(w, M[w])
        halo(w)
        K.say(w, "head")
        sk[w] = wear(w, M[w])
        K.say(w, "robes")
    hand("him", -1, (-0.42, -0.12, 0.95), (-0.42, -0.9, 0.05), (0.30, 0.16, 0.34, 0.55), 0.42, 0.1, 1)
    hand("him", 1, (0.62, -0.62, 0.50), (-0.05, 0.35, 0.95), (0.42, 0.40, 0.44, 0.50), 0.30, 0.0, 2)
    hand("her", 1, (0.62, -0.42, 0.62), (-0.35, -0.35, 0.85), (0.34, 0.26, 0.30, 0.42), 0.46, 0.0, 3)
    hand("her", -1, (-0.66, -0.60, 0.36), (0.05, 0.30, 0.95), (0.40, 0.36, 0.40, 0.48), 0.30, 0.0, 4)
    shard()
    commands()
    hems(sk["him"], sk["her"])
    K.say("hands, fire and ice")
    from mathutils import Matrix
    for o in bpy.data.objects:
        o.matrix_world = Matrix.Translation((0, 0, LIFT)) @ o.matrix_world
    if HALL:
        patch = floor()
        at = pillars()
        shell()
        K.say("hall")
        armillary()
        rubble(at)
        winter(at, patch)
        burning(at)
        K.say("war of the elements")
    sparks()
    if HALL:
        K.keep("suns")


if not K.reuse("suns"):
    build()


class TwoSkies(K.Sky):
    """Ember light in the west, winter in the east, the last pale light above."""

    def air(self, d):
        c = super().air(d)
        side = smooth(d[..., 0] / np.maximum(np.hypot(d[..., 0], d[..., 1]), 1e-3), -0.42, 0.42)[..., None]
        warm = c * P(1.25, 0.70, 0.46) + P(0.10, 0.028, 0.006) * (1 - np.clip(d[..., 2:3] * 1.2, 0, 1))
        return warm * (1 - side) + c * P(0.72, 0.95, 1.22) * side


sky = TwoSkies(unit(P(0.02, 0.62, 0.60)), zenith=0x2A3348, high=0x6E7890, low=0x8D8C92, around=0xE8D9B8, lit=0xD8D4CC, shade=0x4C5060, clouds=0.7, scale=0.7, seed=5, power=0.62, spread=5)
if VIEW == "mask":
    sky.light(0.6, 0)
    K.lamp("AREA", (-1.6, -3.0, 6.0), (0, 0, 5), 90, 0xFFE0C0, 1.2)
    K.camera((0, -4.2, 5.0), (0, 0, 5.0), 95)
    K.shoot("suns-mask", sky, (1920, 1080), 60, fog=0, haze=0, grade=dict(bloom=0))
    sys.exit()

sky.light(0.34, 0)
warm, cold = 0xFF9A48, 0x9CCBFF
S_ = SHARD + P(0, 0, LIFT)
K.lamp("POINT", S_ + P(-0.16, -0.36, 0.10), (0, 0, 0), 46, 0xFFB268, 0.16).visible_glossy = False
K.lamp("POINT", S_ + P(0.18, -0.36, 0.12), (0, 0, 0), 40, 0xB4D8FF, 0.16).visible_glossy = False
# Pale light falls through the broken dome on to shoulders, hoods and the disc.
K.lamp("SPOT", (0.6, 7.5, 17.0), (0, 0.2, 4.6), 12000, 0xE9EEFF, 1.0).data.spot_size = 0.62
# The two halves of the hall light each its own.
K.lamp("AREA", (-6.5, 2.6, 3.2), (-0.8, 0, 3.6), 520, 0xFF6A1C, 3.0)
K.lamp("AREA", (6.5, 2.6, 4.2), (0.8, 0, 3.6), 520, 0x78B4FF, 3.0)
K.lamp("AREA", (9.0, 2.0, 9.5), (11, 9, 3), 1300, 0x86BBFF, 4.0)
K.lamp("AREA", (4.0, -9.0, 7.0), (3.0, 1, 1.0), 260, 0x9CC4FF, 4.0)
K.lamp("AREA", (-4.0, -9.0, 6.0), (-3.0, 1, 1.0), 150, 0xFF9A55, 4.0)
K.lamp("POINT", FIG["him"]["ha"][-1] + P(-0.5, -0.4, 0.7 + LIFT), (0, 0, 0), 70, 0xFF7A2A, 0.3)
K.lamp("POINT", FIG["her"]["ha"][1] + P(0.3, -0.5, 0.75 + LIFT), (0, 0, 0), 26, 0x9CCBFF, 0.3)

if VIEW == "wide":
    arm, at = K.hero("seraphine", (-2.55, -5.1, 0.0), -0.28, dict(J_Bip_R_UpperArm=(0.45, 0.1, -1), J_Bip_R_LowerArm=(0.35, 0.75, -0.2), J_Bip_L_UpperArm=(-0.3, -0.1, -1), J_Bip_L_LowerArm=(-0.25, 0.2, -1), J_Bip_R_UpperLeg=(0.1, 0.08, -1), J_Bip_L_UpperLeg=(-0.1, -0.12, -1)))
    staff(at("J_Bip_R_Hand"), K.wood("w2", 0x46341F), K.steel("o2", 0x3A3A3E, 0xA87A38))
    K.camera((0.45, -13.4, 0.85), (0.0, 0, 3.85), 32)
elif VIEW == "close":
    K.camera((-0.3, -6.9, 4.7), (0.0, 0, 5.22), 50, focus=6.0, fstop=2.0)
elif VIEW == "hands":
    K.camera((0.0, -4.6, 5.1), (0.0, 0, 5.1), 60)


def air(d):
    side = smooth(d[..., 0] / np.maximum(np.hypot(d[..., 0], d[..., 1]), 1e-3), -0.30, 0.30)[..., None]
    up = np.clip(d[..., 2:3] * 1.5, 0, 1)
    hot = P(0.42, 0.125, 0.03) * (1 - up) + P(0.13, 0.055, 0.035) * up
    ice_ = P(0.16, 0.27, 0.42) * (1 - up) + P(0.10, 0.145, 0.22) * up
    return hot * (1 - side) + ice_ * side


class Eye:
    """bpy for K.shoot, but its second render (the depth, everything opaque) leaves out fire and dust."""

    def __init__(self, real, path=()):
        self.real, self.path = real, path

    def __getattr__(self, name):
        got = getattr(self.real, name)
        if self.path + (name,) in ((("ops",), ("ops", "render"))):
            return Eye(got, self.path + (name,))
        if self.path + (name,) == ("ops", "render", "render"):
            def run(**kw):
                flat = bpy.context.scene.view_layers[0].material_override is not None
                for o in bpy.data.objects:
                    if o.get("fx"):
                        o.hide_render = flat
                got(**kw)
                for o in bpy.data.objects:
                    if o.get("fx"):
                        o.hide_render = False
            return run
        return got


K.bpy = Eye(bpy)
K.shoot("suns-" + VIEW, sky, (1920, 1080), 110, fog=0.014 if HALL else 0.0, fog_height=7.0, fog_base=0.0, haze=0.006 if HALL else 0.0, patch=0.8, fog_color=air, far=300.0,
        grade=dict(exposure=1.15, bloom=0.24, rays=0.18, rays_from=0.6, contrast=0.14, saturation=1.08, vignette=0.26, lift=(0.004, 0.004, 0.012)))
