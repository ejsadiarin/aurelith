"""The Faceless Blade, a concept picture (#161): blender -b -P blade_concept.py -- [--view wide|close] [--scale 0.5] [--samples 24] [--regrade] [--reuse] [--skip grove,cliff,cloth]

A master of a hidden village whose carved face was hacked from the cliff; now a
blank paper mask under a split sedge hat. A man's size, chest to -y, going to
+x; the sword trails to -x, and so does the wind.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import concept as K
import numpy as np
from concept import PI, Solids, banner, curve, drape, fbm, hang, lathe, limb, noise, put, ridged, rot, sheet, smooth, tube, unit
from kit import Sock, srgb
from mathutils import Vector
from mathutils.bvhtree import BVHTree

VIEW = K.arg("view", "wide")
SKIP = str(K.arg("skip", "")).split(",")
P = lambda *a: np.array(a, float)
grid = K.stone.grid_faces
K.fresh()

# ---------------------------------------------------------------- how it stands

J = dict(
    pelvis=P(-0.02, 0.0, 0.86), waist=P(0.02, -0.01, 1.0), chest=P(0.09, -0.03, 1.22), neck=P(0.145, -0.055, 1.42), head=P(0.2, -0.1, 1.565),
    shR=P(-0.085, -0.09, 1.37), elR=P(-0.27, -0.1, 1.09), haR=P(-0.36, -0.22, 0.86),
    shL=P(0.28, 0.05, 1.37), elL=P(0.46, -0.05, 1.13), haL=P(0.56, -0.27, 1.02),
    hipR=P(-0.1, 0.0, 0.8), knR=P(-0.44, -0.08, 0.47), anR=P(-0.72, 0.06, 0.12),
    hipL=P(0.08, 0.0, 0.8), knL=P(0.5, -0.17, 0.58), anL=P(0.55, -0.1, 0.12),
)
FACE = unit(P(0.4, -1, -0.05))
BLADE = unit(P(-1, -0.12, -0.3))
SAYA = unit(P(0.62, -0.2, -0.47))
MOON = unit(P(-0.075, 1.0, 0.185))


# ---------------------------------------------------------------- what things are made of


def misty(m, near=4.0, far=45.0, color=(0.17, 0.27, 0.31)):
    """In a mirror the picture's fog is missing (it is laid on afterwards): give far things their fog there."""
    g = K.Graph(m.node_tree)
    out = next(n for n in g.n if n.bl_idname == "ShaderNodeOutputMaterial")
    last = out.inputs[0].links[0].from_socket
    e = g.node("ShaderNodeEmission")
    e.inputs[0].default_value = (*color, 1)
    y = g.xyz(g.geo("Position"))[1]
    cam = Sock(g, g.node("ShaderNodeLightPath").outputs["Is Glossy Ray"])
    mx = g.node("ShaderNodeMixShader")
    g.put(mx.inputs[0], y.step(near, far) * cam * 0.92)
    g.l.new(last, mx.inputs[1])
    g.l.new(e.outputs[0], mx.inputs[2])
    g.l.new(mx.outputs[0], out.inputs[0])
    return m


def mats():
    none = lambda x, y: x * 0

    def leafy(x, y):
        """Bamboo leaves dyed into the hem, a shade lighter."""
        out = x * 0
        r = np.random.default_rng(4)
        for i in range(26):
            cx, cy, a = r.uniform(-0.5, 0.5), 1.35 - abs(r.normal(0, 0.28)), r.normal(0.9, 0.5)
            dx, dy = x - cx, y - cy
            u, v = dx * math.cos(a) + dy * math.sin(a), -dx * math.sin(a) + dy * math.cos(a)
            w = 0.018 * np.clip(1 - (u / 0.11) ** 2, 0, 1) * (1 - 0.6 * u / 0.11)
            out = np.maximum(out, (np.abs(u) < 0.11) * (1 - smooth(np.abs(v), w * 0.7, w + 0.002)) * (np.abs(v) > 0.0018))
        return out

    g = globals()
    g["ROBE"] = K.cloth("robe", banner("robe", 0x232A3A, 0x66748A, leafy, 1.5, 512, seed=3, fade=0.25, torn=0.2, holes=0.3, border=False, sides=0.03), scale=0.4, through=0.12, dirt=0x11141A)
    g["HAKAMA"] = K.cloth("hakama", color=0x50535B, scale=0.4, through=0.06, dirt=0x15161A, sheen=0.35)
    g["TUNIC"] = K.cloth("tunic", color=0x282F40, scale=0.4, through=0.0, dirt=0x12151C, sheen=0.35)
    g["INDIGO"] = K.cloth("indigo", color=0x12151F, scale=0.4, through=0.0, dirt=0x0A0D14)
    g["UNDER"] = K.cloth("under", color=0x6E7074, scale=0.4, through=0.0, dirt=0x2A2B2E)
    g["RED"] = K.cloth("red", color=0xA23A30, scale=0.4, through=0.25, dirt=0x4E1C1A, sheen=0.4)
    g["REDTORN"] = K.cloth("redtorn", banner("redtorn", 0xA23A30, 0x7A2822, none, 3.6, 420, seed=8, fade=0.22, torn=0.2, holes=0.75, border=False, sides=0.07), scale=0.4, through=0.4, dirt=0x5A211C, sheen=0.4)
    g["WRAP"] = K.cloth("wrap", color=0x8C8A82, scale=0.25, through=0.0, dirt=0x35332F)
    g["GLOVE"] = K.leather("glove", 0x2B2A2E, 0.12, 0.6)
    g["ROPE"] = K.leather("rope", 0xA08A62, 0.15, 0.85)
    g["STRAW"] = K.leather("straw", 0xB79A62, 0.12, 0.8)
    g["THREAD"] = K.plain("thread", 0x3A2C20, 0.8)
    g["HAIR"] = K.plain("hair", 0x0C0D12, 0.38)
    g["DARK"] = K.plain("dark", 0x08090C, 0.9)
    g["LACQUER"] = K.plain("lacquer", 0x0B0C12, 0.16, Coat_Weight=1.0, Coat_Roughness=0.06)
    g["IRON"] = K.steel("iron", 0x33353A, 0x8A6A3A, (0.3, 0.5), scale=0.12, rust=0.2)
    g["RAY"] = K.leather("rayskin", 0xC9C2AE, 0.06, 0.5)
    g["CHARM"] = K.cloth("charm", charm_image(), scale=0.2, through=0.4, dirt=0x8A8068, sheen=0)
    g["MASK"] = K.cloth("mask", mask_image(), scale=0.12, through=0.25, dirt=0xB8B2A2, rough=0.75, sheen=0.0, weave=0)
    g["EDGE"] = blade_mat()
    for m in (ROBE, REDTORN):  # their rents are cut from the mesh
        t = m.node_tree
        for l in [l for l in t.links if l.from_node.bl_idname == "ShaderNodeTexImage" and l.from_socket.name == "Alpha"]:
            q = l.to_socket
            t.links.remove(l)
            q.default_value = 1.0
    g["STONE"] = K.stone_mat("path", 0.35, 0.35, moss=0x2C3A22, moss_amount=0.7, tint=(0.72, 0.82, 0.86))
    g["CLIFF"] = K.stone_mat("cliff", 8.0, 0.0, moss_amount=0.35)
    for n in CLIFF.node_tree.nodes:
        if n.bl_idname == "ShaderNodeTexVoronoi":  # its cracks read as crazy paving on a face
            n.inputs["Scale"].default_value = 0.004
    g["CANE"] = misty(cane_mat())
    g["LEAF"] = misty(leaf_mat())
    g["CUT"] = K.plain("cut", 0xE6DDB4, 0.6, Subsurface_Weight=0.2)
    g["LANTERN"] = lantern_mat()
    g["WATER"] = water_mat()


def mask_image():
    h, w = 1000, 760
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w - 0.5, y / h
    p = np.stack([u, v * 1.3, u * 0], -1)
    fibre = fbm(p * (1, 0.35, 1), 60.0, 3, 2) * 0.05 + fbm(p, 4.0, 4, 3) * 0.12
    base = np.array(srgb(0xEDE8DB))[None, None] * (0.97 + fibre)[..., None]
    base = base * (1 - 0.35 * smooth(v + 0.15 * fbm(p, 5.0, 4, 6), 0.86, 1.05))[..., None]
    # One stroke of a wide brush, wet above, dry and streaked below.
    c = 0.012 * np.sin(v * 5) + 0.02 * (v - 0.4)
    wid = 0.072 * (0.55 + 0.75 * np.exp(-(((v - 0.12) / 0.14) ** 2)) + 0.25 * v) * smooth(v, 0.035, 0.075) * (1 - 0.75 * smooth(v, 0.72, 0.93))
    e = np.abs(u - c) + 0.012 * fbm(p, 14.0, 4, 9)
    ink = 1 - smooth(e, wid - 0.004, wid + 0.003)
    dry = smooth(noise(np.stack([(u - c) * 1.0, v * 0.03, u * 0], -1), 150.0, 4) + 0.35 * fbm(p * (1, 0.2, 1), 30.0, 3, 5), 0.95 - 1.35 * smooth(v, 0.25, 0.9), 1.1 - 1.35 * smooth(v, 0.25, 0.9))
    ink = ink * (1 - np.clip(dry, 0, 1) * 0.95) * (v < 0.93)
    r = np.random.default_rng(2)
    for _ in range(9):
        a, b, s = r.normal(0.03, 0.07), r.uniform(0.3, 0.9), r.uniform(0.002, 0.007)
        ink = np.maximum(ink, 1 - smooth(np.hypot(u - a, (v - b) * 1.3), s * 0.7, s))
    col = base * (1 - ink[..., None]) + np.array(srgb(0x0B0B0E)) * ink[..., None]
    return K.picture("mask", np.concatenate([col, np.ones((h, w, 1))], -1))


def charm_image():
    h, w = 420, 128
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w - 0.5, y / h
    p = np.stack([u, v * 3.2, u * 0], -1)
    ink = u * 0
    r = np.random.default_rng(6)
    for i in range(9):
        cy = 0.12 + 0.085 * i
        if i % 2:
            ink = np.maximum(ink, (np.abs(v - cy - 0.02 * u) < 0.011) * (np.abs(u) < r.uniform(0.15, 0.32)))
        else:
            ink = np.maximum(ink, (np.abs(u - r.uniform(-0.15, 0.15) - 0.6 * (v - cy)) < 0.045) * (np.abs(v - cy) < 0.055))
    frame = (np.abs(np.abs(u) - 0.42) < 0.02) * 0.7
    ink = np.maximum(ink, frame) * smooth(fbm(p, 9.0, 3, 2), -0.35, -0.1)
    col = np.array(srgb(0xD8CFB6)) * (1 + 0.25 * fbm(p, 3.0, 4, 3))[..., None]
    col = col * (1 - ink[..., None]) + np.array(srgb(0x3A1512)) * ink[..., None]
    a = 1 - smooth(v + 0.05 * fbm(p, 6.0, 3, 5), 0.95, 0.96)
    return K.picture("charm", np.concatenate([col, a[..., None]], -1))


def blade_mat():
    """Mask r: the hardened edge, clouded where it meets the body."""
    m, g, b, _ = K._mat("blade")
    p = K._where(g)
    e = g.rgb(g.attr("Mask"))[0]
    n = g.noise(p, 45, 4)
    ha = (e + (n - 0.5) * 0.5).step(0.42, 0.6)
    g.put(b.inputs["Base Color"], g.mix(srgb(0x8E98A4), srgb(0xF4F8FF), ha))
    b.inputs["Metallic"].default_value = 1
    g.put(b.inputs["Roughness"], g.lerp(0.13, 0.3, ha))
    g.put(b.inputs["Emission Color"], srgb(0xBFE0EE))
    g.put(b.inputs["Emission Strength"], ha * 0.3 + e.step(0.9, 1.0) * 1.0)
    return m


def cane_mat():
    m, g, b, _ = K._mat("cane")
    p = K._where(g)
    x, y, z = g.xyz(p)
    streak = g.noise(g.join(x * 60, y * 60, z * 1.2), 1.0, 4)
    blot = g.noise(p, 3.0, 5)
    col = g.scale(g.attr("Col"), streak * 0.5 + blot * 0.8 + 0.3)
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Roughness"], blot * 0.3 + 0.22)
    K._bump(g, b, streak, 0.25, 0.004)
    return m


def leaf_mat():
    m, g, b, out = K._mat("leaf")
    g.put(b.inputs["Base Color"], g.attr("Col"))
    b.inputs["Roughness"].default_value = 0.45
    t = g.node("ShaderNodeBsdfTranslucent")
    g.put(t.inputs[0], g.scale(g.attr("Col"), 1.6))
    mx = g.node("ShaderNodeMixShader")
    mx.inputs[0].default_value = 0.45
    g.l.new(b.outputs[0], mx.inputs[1])
    g.l.new(t.outputs[0], mx.inputs[2])
    g.l.new(mx.outputs[0], out.inputs[0])
    return m


def lantern_mat():
    m, g, b, out = K._mat("lantern")
    e = g.node("ShaderNodeEmission")
    z = g.xyz(K._where(g))[2]
    rib = (z * 170).sin().step(-0.9, -0.3)
    mid = 1.0 - (z.abs() * 4.2).sat()
    g.put(e.inputs[0], g.mix(srgb(0xE0561C), srgb(0xFFC070), mid))
    g.put(e.inputs[1], (mid * 9 + 2.5) * (rib * 0.5 + 0.5))
    g.l.new(e.outputs[0], out.inputs[0])
    return m


def water_mat():
    """A film of still water: clear from above, a mirror toward the horizon."""
    m, g, b, out = K._mat("water")
    p = Sock(g, g._one("ShaderNodeNewGeometry").outputs["Position"])
    x, y, _z = g.xyz(p)
    h = g.noise(g.join(x * 1.0, y * 2.2, 0.0), 2.2, 3) * 0.5 + g.noise(g.join(x, y * 1.6, 3.0), 11, 2) * 0.05
    for cx, cy, k in ((J["anR"][0], J["anR"][1], 60.0), (J["anL"][0] + 0.1, J["anL"][1], 52.0), (1.62, -0.62, 75.0)):
        r = ((x - cx) ** 2.0 + (y - cy) ** 2.0) ** 0.5
        h = h + (r * k).sin() * (r * -2.6).exp() * 0.09
    n = g.node("ShaderNodeBump")
    n.inputs["Strength"].default_value = 0.5
    n.inputs["Distance"].default_value = 0.012
    g.put(n.inputs["Height"], h)
    gl = g.node("ShaderNodeBsdfGlossy")
    gl.inputs["Roughness"].default_value = 0.035
    g.put(gl.inputs[0], (0.92, 0.97, 1.0))
    g.l.new(n.outputs[0], gl.inputs["Normal"])
    tr = g.node("ShaderNodeBsdfTransparent")
    g.put(tr.inputs[0], (0.42, 0.55, 0.58))
    fr = g.node("ShaderNodeFresnel")
    fr.inputs[0].default_value = 1.45
    g.l.new(n.outputs[0], fr.inputs["Normal"])
    mx = g.node("ShaderNodeMixShader")
    g.put(mx.inputs[0], (Sock(g, fr.outputs[0]) * 1.5 + 0.06).sat())
    g.l.new(tr.outputs[0], mx.inputs[1])
    g.l.new(gl.outputs[0], mx.inputs[2])
    g.l.new(mx.outputs[0], out.inputs[0])
    return m


# ---------------------------------------------------------------- the figure


class Skin:
    """A surface other things are laid on."""

    def __init__(self, v, f):
        self.t = BVHTree.FromPolygons([Vector(p) for p in v], [tuple(int(i) for i in q) for q in f])

    def lay(self, pts, off):
        """The nearest points of the skin, `off` above it."""
        q = np.asarray(pts, float)
        flat = q.reshape(-1, 3)
        off = np.broadcast_to(off, q.shape[:-1]).ravel()
        out = np.empty_like(flat)
        for i, a in enumerate(flat):
            c, n, _i, _d = self.t.find_nearest(Vector(a))
            out[i] = np.array(c) + np.array(n) * off[i]
        return out.reshape(q.shape)


def band(skin, path, width, off, mat, k=120, m=14, thick=0.006, folds=0.0, seed=0, puff=0.004, name="band"):
    """A folded strip of cloth lying on the skin along a path."""
    c = skin.lay(curve(*path, k=k), 0.02)
    T = unit(np.gradient(c, axis=0))
    near = skin.lay(c, 0.0)
    side = unit(np.cross(T, unit(c - near)))
    u = np.linspace(-1, 1, m)
    W = np.broadcast_to(np.asarray(width, float), (k,))
    q = c[:, None] + side[:, None] * (u[None, :, None] * W[:, None, None] * 0.5)
    L = np.linspace(0, 1, k)[:, None]
    h = off + puff * (1 - u[None] ** 4) + folds * ridged(np.stack([u[None] * W.mean() * 9 + L * 0, L * 0.9 + u[None] * 0.3, u[None] * 0 + L * 0 + seed], -1), 2.2, 3, seed)
    for i in range(3):
        q = skin.lay(q, h)
        q[1:-1] = (q[:-2] + q[1:-1] * 2 + q[2:]) / 4
    uv = np.stack([np.broadcast_to(u * 0.5 + 0.5, (k, m)), np.broadcast_to(L, (k, m))], -1).reshape(-1, 2)
    ob = put(q.reshape(-1, 3), grid(m, k, False), mat, name, uv=uv, sharp=None)
    t = ob.modifiers.new("t", "SOLIDIFY")
    t.thickness, t.offset = thick, 0
    b = ob.modifiers.new("s", "SUBSURF")
    b.levels = b.render_levels = 1
    return ob


def torso():
    s = Solids()
    R = limb(J["neck"], J["waist"], P(0.35, -1, 0))
    e = K.unit
    from mathutils import Matrix

    eu = Matrix(R).to_euler()
    eu = (eu.x, eu.y, eu.z)
    s.ball(J["pelvis"], (0.165, 0.13, 0.13), eu)
    s.limb(J["pelvis"], J["waist"], 0.135, 0.125)
    s.ball(J["waist"], (0.15, 0.115, 0.13), eu)
    s.ball(J["chest"], (0.185, 0.135, 0.19), eu)
    s.limb(J["chest"] + P(0.02, 0, 0.1), J["neck"], 0.12, 0.068)
    s.limb(J["neck"], J["head"], 0.06, 0.06)
    for q in "RL":
        s.limb(J["chest"] + P(0.02, 0, 0.1), J["sh" + q], 0.1, 0.082)
        s.limb(J["sh" + q], J["sh" + q] + (J["el" + q] - J["sh" + q]) * 0.45, 0.083, 0.07)

    def folds(v, n):
        d = v - J["waist"]
        # Pulled from the shoulders to the belt, across the body.
        a = d[:, 0] * 0.8 + d[:, 2] * 0.6
        b = -d[:, 0] * 0.6 + d[:, 2] * 0.8
        c = np.stack([a * 1.0, b * 0.22, d[:, 1] * 0.7], 1)
        c2 = np.stack([b * 1.0, a * 0.2, d[:, 1]], 1)
        w = smooth(d[:, 0], -0.1, 0.2)
        h = (1 - w) * ridged(c, 7.0, 3, 3) + w * ridged(c2, 7.0, 3, 5)
        return v + n * (0.02 * (h - 0.55) + 0.006 * fbm(v, 14.0, 3, 2))[:, None]

    kept = []

    def both(v, n):
        kept.append(v.copy())
        return folds(v, n)

    v, f = s.melt(1.0, 0.006, 90000, both)
    put(v, f, TUNIC, "torso", sharp=None)
    # The same body without folds, for what lies on it.
    v0 = kept[0]
    from mathutils.kdtree import KDTree

    t = KDTree(len(v0))
    for i, a in enumerate(v0):
        t.insert(a, i)
    t.balance()
    return Skin(np.array([v0[t.find(a)[1]] for a in v]), f), R


def dress(skin, R):
    n = J["neck"]
    c = J["chest"]
    at = lambda x, y, z: c + R @ P(x, y, z)
    # Collars: the grey one beneath, the blue one over it, left over right.
    def flap(x, off, w, mat, inn, k, m, folds, puff):
        path = [n + R @ P(-x * 0.01, 0.1, 0.012), n + R @ P(x * 0.06, 0.045, 0.0), n + R @ P(x * (0.078 + inn), -0.05, -0.035), at(x * (0.03 + inn), -0.17, 0.05), at(x * (-0.05 + inn), -0.17, -0.07), at(x * (-0.12 + inn), -0.14, -0.2)]
        band(skin, path, w, off, mat, 120, m, 0.006, folds, k, puff, name="collar")

    flap(-1, 0.006, 0.05, UNDER, -0.028, 0, 10, 0.002, 0.004)
    flap(1, 0.010, 0.05, UNDER, -0.028, 1, 10, 0.002, 0.004)
    # The two fronts of the robe, creased along their fall, each with its collar.
    flap(-1, 0.010, 0.17, TUNIC, 0.075, 4, 36, 0.02, 0.0)
    flap(-1, 0.022, 0.044, INDIGO, 0.0, 2, 10, 0.002, 0.005)
    flap(1, 0.018, 0.17, TUNIC, 0.075, 5, 36, 0.02, 0.0)
    flap(1, 0.030, 0.046, INDIGO, 0.0, 3, 10, 0.002, 0.005)
    # The sash: four turns of dark cloth, a rope of straw over it.
    w0 = J["waist"]
    for i in range(4):
        z = -0.055 + 0.036 * i
        a = np.linspace(0, math.tau, 14)
        tilt = (0.02, -0.024, 0.012, -0.015)[i]
        band(skin, [w0 + P(0.24 * math.sin(t), -0.24 * math.cos(t), z + tilt * math.sin(t + i)) for t in a], 0.052, 0.03 + 0.004 * (i % 2), UNDER if i == 1 else INDIGO, 170, 14, 0.007, 0.008, 11 + i, name="sash")
    for i, z in enumerate((-0.02, 0.006)):
        a = np.linspace(0, math.tau, 900)
        p = skin.lay(np.stack([w0[0] + 0.24 * np.sin(a), w0[1] - 0.24 * np.cos(a), w0[2] + z + 0.012 * np.sin(a * 1 + 1)], 1), 0.05)
        p = np.stack([np.convolve(np.concatenate([p[-41:-1, c], p[:, c], p[1:41, c]]), np.ones(81) / 81, "valid") for c in range(3)], 1)
        tube(p, 0.0115, ROPE, 20, flutes=6, twist=150, seed=i)
    # Its knot, left of the middle, and the ends.
    k = skin.lay(w0 + R @ P(0.05, -0.25, -0.01), 0.062)
    for i in range(3):
        a = np.linspace(0, math.tau, 110)
        X, Y = R @ P(math.cos(i * 1.1), -0.2, math.sin(i * 1.1)), R @ P(-math.sin(i * 1.1) * 0.7, -0.75, math.cos(i * 1.1) * 0.7)
        tube(k + X * (np.cos(a) * 0.027)[:, None] + Y * (np.sin(a) * 0.02)[:, None], 0.0105, ROPE, 16, flutes=6, twist=150, seed=i)
    for i, (dx, L) in enumerate(((-0.05, 0.34), (0.045, 0.26))):
        pts = curve(k, k + P(dx * 0.6, -0.03, -0.05), k + P(dx - 0.05, -0.035, -L * 0.55), k + P(dx - 0.13, -0.02, -L), k=200)
        tube(pts, 0.0105, ROPE, 16, flutes=6, twist=150, seed=i)
        r = np.random.default_rng(i)
        for _ in range(46):
            d = unit(P(-0.45, 0, -1) + r.normal(0, 0.22, 3))
            tube([pts[-1] - d * 0.01, pts[-1] + d * 0.03 + r.normal(0, 0.003, 3), pts[-1] + d * r.uniform(0.05, 0.085)], [0.0016, 0.0014, 0.0005], ROPE, 4, tone=1.2)
    # Paper charms on short threads.
    r = np.random.default_rng(9)
    for i, a in enumerate((-1.25, -0.85, -0.35, 0.75, 1.1, 1.5)):
        b = skin.lay(w0 + R @ P(0.25 * math.sin(a), -0.25 * math.cos(a), -0.02), 0.066)
        L, W = r.uniform(0.11, 0.16), 0.036
        U, S = np.meshgrid(np.linspace(-0.5, 0.5, 6), np.linspace(0, 1, 18))
        lift = 0.35 + 0.25 * r.random()
        drop = b + P(-0.012, -0.006, -0.05)
        side = unit(R @ P(math.cos(a), -math.sin(a), 0) + P(0, 0, r.normal(0, 0.15)))
        v = drop + side * (U * W)[..., None] + P(-1, 0, 0) * (lift * S ** 1.5 * L)[..., None] + P(0, 0, -1) * (S * L * (1 - 0.3 * lift * S))[..., None] + P(0, -1, 0) * (0.012 * np.sin(S * 5 + i) + 0.008 * U)[..., None]
        put(v.reshape(-1, 3), grid(6, 18, False), CHARM, "charm", uv=np.stack([U + 0.5, 1 - S], -1).reshape(-1, 2), sharp=None)
        tube([b, drop], 0.0014, THREAD, 5)


def wraps(a, b, ra, rb, mat, seed, turns=9, front=(0, -1, 0)):
    """A limb bound in strips of cloth, each turn over the last."""
    a, b = np.array(a, float), np.array(b, float)
    L = np.linalg.norm(a - b)

    def shape(t, z, r):
        k = (z / L * turns + t / math.tau + 0.08 * np.sin(t * 2 + seed + z * 40)) % 1
        q = np.stack([np.sin(t) * 0.05, np.cos(t) * 0.05, z], -1)
        return r + 0.0055 * k ** 0.7 * (1 - smooth(k, 0.93, 1.0)) + 0.005 * fbm(q, 40.0, 3, seed)

    z = np.linspace(0, L, 260)
    lathe([(rb + (ra - rb) * t + 0.008 * math.sin(t * PI), t * L) for t in z / L], mat, b, limb(a, b, front), sides=80, shape=shape, seed=seed, name="wraps")


def hand(at, axis, elbow, r, flip, seed):
    """A gloved hand closed round a bar of radius r at `at`. axis: along the bar to the thumb's side; flip 1 a right hand."""
    Z = unit(axis)
    Y = -unit(np.asarray(elbow) - at)
    Y = unit(Y - Z * (Y @ Z))
    X = np.cross(Y, Z) * flip
    W = lambda x, y, z: at + X * x + Y * y + Z * z
    ring = lambda a, rad, z: W(math.cos(a) * rad, math.sin(a) * rad, z)
    seams = lambda v, n: v + n * (0.0011 * ridged(v, 60.0, 2, seed) - 0.0004)[:, None]
    knuckles = []
    for k in range(4):
        z = (1.5 - k) * 0.0218
        s = (1.0, 1.06, 1.02, 0.88)[k]
        sl = 0.004 * (k - 1.5)
        j = [ring(-0.35 + sl, r + 0.0255, z * 0.95), ring(0.75, r + 0.024 * s, z), ring(1.95, r + 0.0125, z - 0.001), ring(2.85 + 0.12 * math.sin(k * 2 + seed), r + 0.0095, z - 0.002)]
        q = Solids()
        for i, (ra, rb) in enumerate(((0.0118, 0.0112), (0.0108, 0.0098), (0.0098, 0.0088))):
            q.limb(j[i], j[i + 1], ra * s, rb * s, 16)
        q.ball(j[1], (0.0122 * s,) * 3)
        K.melted(q, 0.0014, 9000, seams, GLOVE, "finger")
        knuckles.append(j[0])
        # A strip of binding round the middle of each finger.
        m, d = (j[0] + j[1]) / 2, unit(j[1] - j[0])
        u = unit(np.cross(d, Z))
        a = np.linspace(0, math.tau * 2.4, 40)
        tube(m + (u[None] * np.cos(a)[:, None] + np.cross(d, u)[None] * np.sin(a)[:, None]) * 0.0122 * s + d * ((a / a[-1] - 0.5) * 0.017)[:, None], 0.0032, WRAP, 6, flat=1.0, tone=0.7)
    wrist = W(0.02, -0.092, -0.006)
    q = Solids()
    for k, kn in enumerate(knuckles):
        q.limb(kn, W(0.024, -0.075, 0.012 - 0.012 * k), 0.0135, 0.016, 16)
    q.limb(W(0.02, -0.03, -0.02), W(0.02, -0.08, -0.008), 0.02, 0.022)
    q.limb(W(0.018, -0.07, -0.002), wrist, 0.025, 0.025)
    q.limb(W(0.012, -0.06, 0.018), W(0.0, -r - 0.018, 0.036), 0.019, 0.015)
    K.melted(q, 0.002, 26000, lambda v, n: v + n * (0.002 * ridged(v, 34.0, 3, seed))[:, None], GLOVE, "palm")
    # Thumb, laid over the first finger.
    t = [W(0.002, -r - 0.018, 0.036), ring(-2.2, r + 0.016, 0.045), ring(-3.0, r + 0.0125, 0.043), ring(-3.75, r + 0.0125, 0.039)]
    q = Solids()
    for i, (ra, rb) in enumerate(((0.0145, 0.0125), (0.0125, 0.0112), (0.0112, 0.0095))):
        q.limb(t[i], t[i + 1], ra, rb, 16)
    K.melted(q, 0.0014, 9000, seams, GLOVE, "thumb")
    # A guard of cloth over the back of the hand, tied at the wrist.
    U, V = np.meshgrid(np.linspace(-1, 1, 16), np.linspace(0, 1, 26))
    v = W(0, 0, 0) + X * (0.039 + r * 0.55 + 0.006 * (1 - U ** 2) - 0.012 * U ** 2 - 0.004 * V + 0.0012 * np.sin(U * 9 + V * 7))[..., None] + Y * (-0.002 - 0.012 * (1 - U ** 2) * 0 - 0.095 * V + 0.012 * (1 - np.abs(U)) * (1 - V))[..., None] + Z * (U * (0.04 - 0.006 * V))[..., None]
    ob = put(v.reshape(-1, 3), grid(16, 26, False), TUNIC, "tekko", uv=np.stack([U, V], -1).reshape(-1, 2), sharp=None)
    md = ob.modifiers.new("t", "SOLIDIFY")
    md.thickness = 0.003
    return wrist


def arms():
    r = {}
    for q, ax, rad, fl in (("R", BLADE, 0.0165, 1), ("L", SAYA, 0.021, -1)):
        w = hand(J["ha" + q], ax, J["el" + q], rad, fl, 3 if q == "R" else 5)
        e = J["el" + q]
        d = unit(e - w)
        wraps(e - d * 0.02, w - d * 0.012, 0.05, 0.031, WRAP, 2 if q == "R" else 7, 10)
        # Cord round the binding.
        F = limb(e, w)
        a = np.linspace(0, math.tau * 3, 90)
        tube(w + d * 0.02 + (F @ np.stack([0.036 * np.cos(a), 0.036 * np.sin(a), a / a[-1] * 0.018])).T, 0.0026, RED, 6)
        s = Solids()
        s.limb(J["sh" + q], e, 0.062, 0.05)
        K.melted(s, 0.01, 5000, None, UNDER, "arm")


def feet():
    for q, d in (("R", unit(P(-0.35, -1, 0))), ("L", unit(P(1, -0.45, 0)))):
        a, k = J["an" + q].copy(), J["kn" + q]
        if q == "R":
            d = unit(P(0.25, -1, 0))
        side = np.cross(P(0, 0, 1), d) * (1 if q == "L" else -1)  # to the great toe
        side = side * (-1 if q == "L" else -1)
        s = Solids()
        g = lambda f, o, z: P(a[0], a[1], 0) + d * f + side * o + P(0, 0, z)
        s.limb(a + P(0, 0, 0.03), g(-0.035, 0, 0.055), 0.045, 0.04)
        s.limb(a, g(0.08, 0.0, 0.05), 0.045, 0.036)
        s.limb(g(0.06, 0.012, 0.045), g(0.125, 0.018, 0.036), 0.034, 0.028)
        s.limb(g(0.05, -0.018, 0.04), g(0.12, -0.02, 0.033), 0.033, 0.027)
        s.limb(g(0.12, 0.026, 0.034), g(0.19, 0.03, 0.03), 0.021, 0.017)
        for o, L in ((0.0, 0.18), (-0.016, 0.17), (-0.032, 0.155)):
            s.limb(g(0.11, o - 0.006, 0.032), g(L, o - 0.008, 0.028), 0.019, 0.015)
        K.melted(s, 0.003, 24000, lambda v, n: v + n * (0.003 * ridged(v, 20.0, 3, 3))[:, None], TUNIC, "foot")
        # The sandal: plaited straw in rows.
        for i in range(24):
            f = -0.07 + 0.012 * i
            w = 0.042 - 0.008 * smooth(-f, 0.0, 0.07) - 0.02 * smooth(f, 0.15, 0.2)
            t = np.linspace(-1, 1, 14)
            tube(np.array([g(f + 0.003 * math.sin(u * 9 + i * PI), u * w - 0.002, 0.008 + 0.002 * math.cos(u * 9 + i * PI)) for u in t]), 0.0072, STRAW, 7, seed=i, tone=0.8)
        for p in ([g(0.135, 0.008, 0.02), g(0.12, 0.006, 0.07), g(0.05, 0.035, 0.075), g(-0.02, 0.05, 0.06)], [g(0.135, 0.008, 0.02), g(0.12, 0.004, 0.07), g(0.05, -0.04, 0.075), g(-0.02, -0.05, 0.06)]):
            tube(curve(*p, k=24), 0.006, ROPE, 10, flutes=4, twist=200)
        t = np.linspace(0, math.tau * 2, 60)
        tube(np.stack([a[0] + 0.05 * np.cos(t), a[1] + 0.05 * np.sin(t), 0.11 + 0.03 * t / t[-1]], 1), 0.0055, ROPE, 10, flutes=4, twist=200)
        wraps(k + (a - k) * 0.35, a + P(0, 0, 0.02), 0.062, 0.042, WRAP, 21, 11)


def head():
    """A dark cowl, a sheet of paper for a face, a split hat of sedge."""
    c = J["head"]
    R = limb(P(0, 0, 1) - FACE * 0.08, P(0, 0, 0), FACE)  # local -y is the face
    s = Solids()
    s.ball(c + R @ P(0, 0.012, 0.02), (0.082, 0.098, 0.108))
    s.limb(c + R @ P(0, -0.012, -0.05), c + R @ P(0, -0.02, -0.08), 0.066, 0.055)
    K.melted(s, 0.004, 24000, lambda v, n: v + n * (0.006 * ridged((v - c) * (1, 1, 0.35), 16.0, 3, 6))[:, None], DARK, "cowl")
    # The mask: an egg of stiff paper, creased, a hint of brow and nose under it.
    nu, nv = 90, 120
    U, V = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    zz = 0.118 - 0.245 * V
    half = 1.12 * np.where(V < 0.42, np.sqrt(np.clip(1 - ((0.42 - V) / 0.47) ** 2, 0, 1)), np.clip(1 - ((V - 0.42) / 0.6) ** 2.3, 0, 1) ** 0.62)
    half = np.maximum(half, 0.02)
    A = U * half * (1 + 0.02 * noise(np.stack([V, U * 0, U * 0], -1), 14.0, 3))
    rx, ry = 0.087 * (1 - 0.18 * smooth(V, 0.45, 1.0)), 0.112
    d = np.stack([np.sin(A) * rx, -np.cos(A) * ry, zz], -1)
    x = d[..., 0] / 0.087
    nose = 0.017 * np.exp(-((x / 0.17) ** 2)) * smooth(V, 0.36, 0.62) * (1 - smooth(V, 0.63, 0.7))
    brow = 0.006 * np.exp(-(((V - 0.36) / 0.05) ** 2)) * (1 - smooth(np.abs(x), 0.55, 0.9)) - 0.006 * np.exp(-(((V - 0.46) / 0.05) ** 2)) * np.exp(-(((np.abs(x) - 0.42) / 0.2) ** 2))
    chin = 0.006 * np.exp(-(((V - 0.9) / 0.07) ** 2)) * np.exp(-((x / 0.35) ** 2))
    q = np.stack([U * 0.6, V, U * 0], -1)
    crease = -0.0022 * np.exp(-np.abs(V - 0.5 - 0.02 * U) / 0.006) - 0.0016 * np.exp(-np.abs(U - 0.36 + 0.1 * V) / 0.012) + 0.0018 * np.abs(fbm(q, 5.0, 3, 4)) * 2
    d[..., 1] -= nose + brow + chin + crease + 0.004
    d[..., 1] += 0.012 * smooth(np.abs(U), 0.8, 1.0) * fbm(np.stack([V, np.sign(U), U * 0], -1), 6.0, 2, 8)
    v = c + d.reshape(-1, 3) @ R.T
    uv = np.stack([np.sin(A) / 1.85 + 0.5, 1 - V], -1).reshape(-1, 2)
    ob = put(v, grid(nu, nv, False), MASK, "mask", uv=uv, sharp=None)
    md = ob.modifiers.new("t", "SOLIDIFY")
    md.thickness = 0.0018
    for x in (-1, 1):
        b = c + R @ P(x * 0.083, -0.03, 0.035)
        tube(curve(b, c + R @ P(x * 0.095, 0.02, 0.04), c + R @ P(x * 0.07, 0.09, 0.035), c + R @ P(0, 0.115, 0.03), k=30), 0.0028, RED, 7)
        K.studs([b], 0.0045, RED, 0)
    hat(c + R @ P(0.0, 0.012, 0.088), rot(0, 0, 0) @ R @ rot(-0.11, 0.09, 0))
    # Black hair, tied low, drawn out by the wind.
    r = np.random.default_rng(3)
    root = c + R @ P(-0.03, 0.095, -0.03)
    paths = []
    locks = [(r.normal(0, 1, 3), r.uniform(0.36, 0.64), r.normal(0, 1, 3)) for _ in range(26)]
    for i in range(900):
        o, L, w = locks[i % 26]
        o, L, w = o + r.normal(0, 0.16, 3), L * r.uniform(0.86, 1.04), w + r.normal(0, 0.16, 3)
        t = np.linspace(0, 1, 16)[:, None]
        p = root + o * 0.009 * (1 + 2.4 * t) + P(-1, 0.18, -0.62) * L * t + P(0, 0, 1) * (0.2 * L * t ** 2) + P(0.05, 0.25, 1) * (0.045 * np.sin(t * 5.2 + 0.25 * w[0]) * t) + w * 0.022 * t ** 2
        paths.append((p, 0.0009))
    for i in range(70):  # loose locks from under the brim, past the mask
        x = r.choice([-1, 1])
        b = c + R @ P(x * r.uniform(0.07, 0.09), r.uniform(-0.05, 0.03), 0.05)
        L = r.uniform(0.14, 0.3)
        t = np.linspace(0, 1, 16)[:, None]
        w = r.normal(0, 1, 3)
        paths.append((b + P(-0.55, -0.1, -0.85) * L * t + P(-0.5, 0, 0.35) * L * t ** 2 + w * 0.012 * t + P(0, 0, 0.012) * np.sin(t * 6 + w[0]), 0.0008))
    strands(paths, HAIR, "hair")
    a = np.linspace(0, math.tau * 3, 60)
    X = limb(P(1, -0.18, 0.62), P(0, 0, 0))
    tube(root + P(-0.02, 0.004, -0.013) + (X @ np.stack([0.016 * np.cos(a), 0.016 * np.sin(a), (a / a[-1] - 0.5) * 0.02])).T, 0.003, RED, 6)


def strands(paths, mat, name, sides=4, tones=None, taper=0.35):
    """Many thin tubes as one mesh: [(points (k, 3), radius or radii)], all with the same k."""
    Q = np.array([p for p, _ in paths])
    n, k = Q.shape[:2]
    rad = np.array([np.broadcast_to(r, (k,)) if np.ndim(r) else r * (1 - (1 - taper) * np.linspace(0, 1, k) ** 3) for _, r in paths])
    T = unit(np.gradient(Q, axis=1))
    X = unit(np.cross(T, P(0.31, 0.22, 0.93)))
    Y = np.cross(T, X)
    a = np.linspace(0, math.tau, sides, endpoint=False)
    v = Q[:, :, None] + (X[:, :, None] * np.cos(a)[:, None] + Y[:, :, None] * np.sin(a)[:, None]) * rad[..., None, None]
    f = grid(sides, k, True)
    f = (f[None] + (np.arange(n) * k * sides)[:, None, None]).reshape(-1, 4)
    t = np.ones(n) if tones is None else np.asarray(tones)
    col = np.repeat(np.repeat(t[:, None], k * sides, 0).reshape(-1, 1), 3, 1)
    return put(v.reshape(-1, 3), f, mat, name, col=col, sharp=None)


def hat(at, R):
    """Sedge laid in three courses from the crown, sewn round and round, the rim frayed; split over the left ear."""
    rad, high = 0.335, 0.165
    r = np.random.default_rng(7)
    # Distance down the cone 0..1 → radius and height: a low bell that flares a little.
    prof = lambda t: (rad * t, high * (1 - t ** 0.92) - 0.012 * np.sin(np.clip(t, 0, 1) * PI) - 0.02 * np.clip(t - 0.85, 0, 1))
    split = 1.02  # its angle from the front toward +x
    paths, tones = [], []
    for course, (t0, t1, n, lift) in enumerate(((0.52, 1.03, 1500, 0.0), (0.24, 0.7, 900, 0.006), (0.0, 0.4, 520, 0.012))):
        for i in range(n):
            a = (i + r.uniform(-0.4, 0.4)) / n * math.tau
            da = (a - split + PI) % math.tau - PI
            end = t1 + abs(r.normal(0, 0.018)) + (0.09 * r.random() if r.random() < 0.05 else 0) - (0.07 * r.random() if r.random() < 0.06 else 0)
            gap = 0.0
            if course < 2:
                w = 0.10 if course == 0 else 0.05
                if abs(da) < w * 0.55:
                    if r.random() < 0.82:
                        continue
                    end = r.uniform(t0 + 0.05, t1 * 0.85)
                gap = np.sign(da) * 0.11 * math.exp(-abs(da) / 0.13)
            t = np.linspace(t0, end, 9)
            rr, z = prof(t)
            s = (t - t0) / (end - t0)
            aa = a + gap * s ** 1.6 + r.normal(0, 0.012) * s
            droop = -abs(gap) * 0.45 * s ** 2 * (1 if da > 0 else 0.25) + r.normal(0, 0.0035) * s ** 2
            z = z + lift * (1 - 0.6 * s) + r.uniform(0, 0.003) + droop + 0.004 * np.sin(a * 5 + 1) * t
            paths.append((np.stack([rr * np.sin(aa), -rr * np.cos(aa), z], 1) @ R.T + at, r.uniform(0.00115, 0.0019)))
            tones.append(np.clip(r.normal(0.85, 0.28), 0.25, 1.5) * (0.55 if r.random() < 0.12 else 1))
    strands(paths, STRAW, "sedge", 4, tones, 0.5)
    # Sewing: rings of dark thread, in short stitches.
    for i, t in enumerate(np.linspace(0.09, 0.97, 17)):
        a = split + np.linspace(0.13 if t > 0.5 else 0.0, math.tau - (0.13 if t > 0.5 else 0), 260)
        rr, z = prof(t)
        z = z + (0.0155 if t < 0.4 else 0.0085 if t < 0.7 else 0.0035) + 0.0012 * np.sin(a * 90) + 0.004 * np.sin(a * 5 + 1) * t
        tube(np.stack([rr * np.sin(a), -rr * np.cos(a), z], 1) @ R.T + at, 0.0011, THREAD, 5)
    # Below: a lining, ribs of split bamboo, a hoop.
    n = 160
    a, t = np.meshgrid(split + np.linspace(0.12, math.tau - 0.12, n), np.linspace(0.02, 0.97, 20))
    rr, z = prof(t)
    v = np.stack([rr * np.sin(a), -rr * np.cos(a), z - 0.004 + 0.004 * np.sin(a * 5 + 1) * t], -1).reshape(-1, 3) @ R.T + at
    put(v, grid(n, 20, False), STRAW, "lining", col=np.full((len(v), 3), 0.35), sharp=None)
    for i in range(18):
        b = split + 0.17 + i / 17 * (math.tau - 0.34)
        rr, z = prof(np.linspace(0.05, 0.98, 12))
        tube(np.stack([rr * math.sin(b), -rr * math.cos(b), z - 0.008], 1) @ R.T + at, 0.0026, STRAW, 6, tone=0.6)
    for t, w in ((0.42, 0.003), (0.72, 0.003), (0.965, 0.0045)):
        a = split + np.linspace(0.12, math.tau - 0.12, 160)
        rr, z = prof(t)
        tube(np.stack([rr * np.sin(a), -rr * np.cos(a), a * 0 + z - 0.009 + 0.004 * np.sin(a * 5 + 1) * t], 1) @ R.T + at, w, STRAW, 7, tone=0.6)
    # A tuft at the crown, bound.
    rr, z = prof(0.0)
    top = P(0, 0, z + 0.012)
    pp = []
    for i in range(90):
        d = r.normal(0, 1, 3) * (0.5, 0.5, 0.15)
        s = np.linspace(0, 1, 9)[:, None]
        pp.append(((top + d * 0.012 * (1 + s) + P(0, 0, 0.035) * s + d * 0.02 * s ** 2) @ R.T + at, 0.0013))
    strands(pp, STRAW, "tuft", 4, r.uniform(0.6, 1.2, 90))
    a = np.linspace(0, math.tau * 3, 50)
    tube(np.stack([0.013 * np.cos(a), 0.013 * np.sin(a), z + 0.02 + 0.006 * a / a[-1]], 1) @ R.T + at, 0.0022, RED, 6)


def sword():
    """A metre and two thirds of blade, two fingers wide; and what it came out of."""
    g = J["haR"]
    Z = BLADE
    E = unit(P(0, -0.25, -1) - Z * (P(0, -0.25, -1) @ Z))  # to the edge
    N = np.cross(Z, E)  # across the flat
    if N[1] > 0:
        N = -N
    L, back = 1.66, 0.012
    W = lambda z, e, n: g + Z * z + E * e + N * n
    bend = lambda z: -0.05 * (np.clip(z - 0.075, 0, None) / L) ** 1.8  # it curves away from the edge
    k = 200
    z = np.linspace(0, L, k)
    tip = smooth(z, L - 0.055, L)
    wid = (0.031 - 0.008 * z / L)
    th = 0.0068 - 0.002 * z / L
    #             e (fraction of width), n (fraction of thickness), hardened
    prof = [(0.5, 0.0, 1.0), (0.42, 0.13, 1.0), (0.2, 0.33, 0.35), (-0.18, 0.5, 0.0), (-0.44, 0.38, 0.0), (-0.5, 0.0, 0.0), (-0.44, -0.38, 0.0), (-0.18, -0.5, 0.0), (0.2, -0.33, 0.35), (0.42, -0.13, 1.0)]
    rows, mk = [], []
    for e, n, h in prof:
        ee = e * wid * (1 - 0.0 * tip) + bend(z + 0.1)
        ee = np.where(e > -0.5, ee + (-0.5 * wid - e * wid) * tip ** 1.6, ee)
        rows.append(g + Z * (z + 0.105)[:, None] + E * ee[:, None] + N * (n * th * (1 - tip * 0.9))[:, None])
        mk.append(np.full(k, h))
    v = np.stack(rows, 1).reshape(-1, 3)
    m = np.zeros((len(v), 3))
    m[:, 0] = np.stack(mk, 1).ravel()
    s = len(prof)
    put(v, [grid(s, k, True), np.arange(s)[None], ((k - 1) * s + np.arange(s))[::-1][None]], EDGE, "blade", mask=m, sharp=12, fix=True)
    Rz = limb(Z, P(0, 0, 0), -N)
    flat = 0.72
    # Collar, guard, grip.
    lathe([(0.0135, 0.092), (0.0175, 0.093), (0.017, 0.12), (0.0155, 0.128)], IRON, g, Rz, sides=48, squash=0.45, gild=lambda a, z: z * 0 + 1)
    lathe([(0.012, 0.083), (0.033, 0.0835), (0.036, 0.0855), (0.036, 0.089), (0.033, 0.091), (0.012, 0.0915)], IRON, g, Rz, sides=96, shape=lambda a, z, r: r * (1 + 0.05 * np.cos(a * 4)), gild=lambda a, z: z * 0)
    r0, z0, z1 = 0.0155, -0.315, 0.082
    zz = np.linspace(z0, z1, 60)
    rr = r0 * (1 + 0.12 * ((zz + 0.11) / 0.2) ** 2)
    lathe(list(zip(rr, zz)), RAY, g, Rz, sides=40, squash=flat)
    turns = 17
    a = np.linspace(0, math.tau * turns / 2, 900)
    zc = z0 + 0.012 + (z1 - z0 - 0.02) * a / a[-1]
    rc = np.interp(zc, zz, rr) + 0.0018
    for ph in (0, PI):
        for sgn in (1, -1):
            up = 0.0012 * np.cos(a * 1 + ph) * sgn
            q = np.stack([(rc + up) * np.sin(sgn * a + ph), -(rc + up) * np.cos(sgn * a + ph) * flat, zc], 1)
            tube(q @ Rz.T + g, 0.0034, HAKAMA, 7, flat=1.0, tone=0.55)
    lathe([(0.012, z0 - 0.014), (0.0175, z0 - 0.012), (0.0195, z0), (0.018, z0 + 0.012)], IRON, g, Rz, sides=40, squash=flat, gild=lambda a, z: z * 0 + 0.7)
    # A cord and one paper charm from the pommel.
    b = W(z0 - 0.012, 0, 0)
    c = curve(b, b + P(0.0, -0.01, -0.04), b + P(-0.03, -0.012, -0.1), b + P(-0.075, -0.01, -0.15), k=24)
    tube(c, 0.0026, RED, 8, flutes=3, twist=300)
    r = np.random.default_rng(3)
    strands([(c[-1] + unit(P(-0.6, 0, -1) + r.normal(0, 0.12, 3)) * np.linspace(0, r.uniform(0.05, 0.075), 6)[:, None], 0.0008) for _ in range(90)], RED, "tassel")

    # The scabbard, its mouth empty.
    h = J["haL"]
    Rs = limb(SAYA, P(0, 0, 0), P(-0.2, -1, 0.0))
    zs = np.linspace(-0.27, 1.36, 90)
    path = h + SAYA * zs[:, None] - unit(np.cross(SAYA, P(0, 1, 0))) * (0.05 * (((zs - 0.4) / 0.9) ** 2 - 0.2))[:, None] * -1
    path = path - (np.interp(0, zs, path[:, 0]) * P(1, 0, 0) + np.interp(0, zs, path[:, 1]) * P(0, 1, 0) + np.interp(0, zs, path[:, 2]) * P(0, 0, 1)) + h
    tube(path, 0.0205 - 0.003 * smooth(zs, 0.2, 1.36), LACQUER, 40, flat=0.72)
    T0 = unit(path[0] - path[1])
    Rm = limb(T0, P(0, 0, 0), P(-0.2, -1, 0))
    lathe([(0.011, -0.03), (0.0225, -0.03), (0.0235, -0.026), (0.0235, 0.002), (0.0215, 0.005), (0.0165, 0.005), (0.0155, -0.012), (0.0, -0.013)], IRON, path[0], Rm, sides=48, squash=0.75, gild=lambda a, z: (z < 0) * 1.0)
    lathe([(0.0, 0.0055), (0.0162, 0.0054)], DARK, path[0], Rm, sides=40, squash=0.75)
    for i, w in ((-1, 0.05), (-14, 0.012), (30, 0.012)):
        Rk = limb(unit(path[i] - path[i - 1]), P(0, 0, 0), P(-0.2, -1, 0))
        lathe([(0.012, -w), (0.0215, -w), (0.0225, -w * 0.8), (0.0215, 0.002), (0.012, 0.004)], IRON, path[i], Rk, sides=40, squash=0.75, gild=lambda a, z: z * 0 + 1)
    # Its cord, wound and hanging.
    a = np.linspace(0, math.tau * 7, 200)
    q = h + SAYA * (-0.17 + 0.05 * a / a[-1])[:, None] + (Rs @ np.stack([0.0225 * np.cos(a), 0.0165 * np.sin(a), a * 0])).T
    tube(q, 0.0034, RED, 7)
    b = q[-1]
    for dx in (0.0, 0.03):
        c = curve(b, b + P(-0.02 - dx, -0.02, -0.06), b + P(-0.08 - dx, -0.02, -0.17 + dx), b + P(-0.17 - dx, 0.0, -0.25 + 2 * dx), k=30)
        tube(c, 0.0032, RED, 8, flutes=3, twist=300)
        strands([(c[-1] + unit(P(-0.7, 0, -0.8) + r.normal(0, 0.12, 3)) * np.linspace(0, r.uniform(0.04, 0.06), 6)[:, None], 0.0008) for _ in range(70)], RED, "tassel")


# ---------------------------------------------------------------- its cloth


def hakama_leg(q):
    """One leg of the pleated trousers: rings from the belt down along the leg, wide at the hem."""
    x = -1 if q == "R" else 1
    nu, nv = 150, 64
    w, hip, kn, an = J["pelvis"] + P(0, 0, 0.09), J["hip" + q], J["kn" + q], J["an" + q]
    out = unit((an - hip) * (1, 1, 0))
    cen = curve(w + P(x * 0.045, 0, 0), hip + P(x * 0.03, -0.01, 0.0), kn + P(-x * 0.0, 0.0, -0.02), (kn + an) / 2 + P(0, 0, -0.03) - out * 0.03, an + P(0, 0, 0.0) - out * 0.05, k=nv)
    s = np.linspace(0, 1, nv)
    rx = np.interp(s, [0, 0.12, 0.45, 0.8, 1], [0.105, 0.15, 0.17, 0.215, 0.25])
    ry = np.interp(s, [0, 0.12, 0.45, 0.8, 1], [0.135, 0.15, 0.17, 0.205, 0.235])
    a = np.linspace(0, math.tau, nu, endpoint=False)
    A, S = np.meshgrid(a, s)
    # Knife pleats: a saw wave, deeper to the hem.
    pl = ((A / math.tau * 15) % 1)
    pl = np.where(pl < 0.78, pl / 0.78, (1 - pl) / 0.22) - 0.5
    amp = (0.016 + 0.026 * S) * smooth(S, -0.05, 0.06)
    v = cen[:, None] + np.stack([(rx[:, None] + pl * amp) * np.sin(A), -(ry[:, None] + pl * amp) * np.cos(A), A * 0], -1)
    v[..., 2] = np.maximum(v[..., 2], 0.05)
    uv = np.stack([A / math.tau, 1 - S], -1).reshape(-1, 2)
    return v.reshape(-1, 3), grid(nu, nv, True), uv, (S.ravel() < 0.03).astype(float)


def sleeve(q):
    """Wide, open below the elbow, cut short and frayed."""
    s_, e, h = J["sh" + q], J["el" + q], J["ha" + q]
    nu, nv = 72, 56
    end = e + (h - e) * 0.42
    cen = curve(s_ + (J["neck"] - s_) * 0.42 + P(0, 0, -0.045), s_ + P(0, 0, -0.012), s_ + (e - s_) * 0.45, e, end, k=nv)
    T = unit(np.gradient(cen, axis=0))
    s = np.linspace(0, 1, nv)
    a = np.linspace(0, math.tau, nu, endpoint=False)
    rows = []
    for i in range(nv):
        F = limb(T[i], P(0, 0, 0), P(0.2, -1, 0))
        r = np.interp(s[i], [0, 0.2, 0.6, 1], [0.1, 0.1, 0.108, 0.12])
        low = np.interp(s[i], [0, 0.3, 1], [0, 0.05, 0.26])
        p = np.stack([np.sin(a) * r, -np.cos(a) * r, a * 0], 1) @ F.T
        dn = np.clip(-unit(p)[:, 2], 0, 1) ** 1.5
        rows.append(cen[i] + p + P(-0.15, 0, -1) * (dn * low)[:, None] + unit(p) * (0.006 * np.sin(a * 9 + s[i] * 4))[:, None])
    v = np.array(rows)
    A, S = np.meshgrid(a, s)
    uv = np.stack([A / math.tau, 1 - 0.93 * S], -1).reshape(-1, 2)
    return v.reshape(-1, 3), grid(nu, nv, True), uv, (S.ravel() < 0.2).astype(float)


def tail(a0, a1, L, seed, R, wind=0.5, nu=56, nv=70, lift=0.0):
    """A tail of the outer robe from the belt."""
    w = J["waist"] + P(0, 0, -0.03)
    a = np.linspace(a0, a1, 12)
    top = [w + R @ P(0.2 * math.sin(t), -0.172 * math.cos(t), 0.0) for t in a]
    A = lambda U: a0 + (a1 - a0) * U

    def down(U, S):
        o = np.stack([np.sin(A(U)), -np.cos(A(U)), U * 0], -1) @ R.T
        fold = 0.03 * np.sin(U * math.tau * 2.5 + seed) * smooth(S, 0.03, 0.4)
        return o * (0.12 * smooth(S, 0, 0.22) + 0.2 * S * L + fold)[..., None] + P(-wind, 0, 0) * (S ** 1.5 * L)[..., None] + P(0, 0, -1) * (S * L * (0.93 - lift * S))[..., None]

    return sheet(top, down, nu, nv, seed=seed)


def scarf_tail(root, L, w0, w1, rise, sway, seed, nu=30, nv=120):
    """A streamer already in the wind."""
    s = np.linspace(0, 1, nv)
    mid = root + P(-1, sway, 0) * (s * L)[:, None] + P(0, 0, 1) * (rise * s * L + 0.09 * np.sin(s * 7.5 + seed) * s ** 0.7)[:, None] + P(0, 1, 0) * (0.1 * np.sin(s * 6 + seed * 2) * s)[:, None]
    u = np.linspace(-0.5, 0.5, nu)
    U, S = np.meshgrid(u, s)
    w = (w0 + (w1 - w0) * smooth(s, 0, 0.5))[:, None]
    tw = 0.7 * np.sin(s * 4.5 + seed)[:, None] * 0.9
    v = mid[:, None] + P(0, 0, -1) * (U * w * np.cos(tw))[..., None] + P(0, -1, 0) * (U * w * np.sin(tw) + 0.022 * np.sin(U * 19 + S * 3 + seed) * (1.2 - S))[..., None]
    return v.reshape(-1, 3), grid(nu, nv, False), np.stack([U + 0.5, 1 - S], -1).reshape(-1, 2), (S.ravel() < 0.02).astype(float)


def neck_wrap():
    """The scarf round the neck: crumpled turns, up to the chin of the mask."""
    n = J["neck"]
    for i, (z, rx, ry, h, th, tx, ty) in enumerate(((-0.022, 0.118, 0.112, 0.036, 0.03, 0.12, -0.1), (0.018, 0.1, 0.1, 0.036, 0.028, -0.1, 0.16), (0.05, 0.088, 0.094, 0.026, 0.024, 0.1, -0.06))):
        nu, nv = 240, 60
        a, b = np.linspace(0, math.tau, nu, endpoint=False), np.linspace(0, math.tau, nv, endpoint=False)
        A, B = np.meshgrid(a, b)
        q = np.stack([np.cos(A) * 0.25, np.sin(A) * 0.25, np.sin(B) * 0.7 + i], -1)
        cr = ridged(q, 1.9, 4, 3 + i) - 0.4
        wob = 0.35 * np.sin(A * 2 + i) + 0.2 * np.sin(A * 3 + 2 * i)
        k = 1 + 0.55 * cr + 0.12 * np.sin(B * 6 + A * 3 + 3 * fbm(q, 1.2, 2, i))
        rr = np.cos(B) * th * k
        zz = np.sin(B + wob * 0.4) * h * k + z + tx * rx * np.sin(A) * 1.0 + ty * ry * np.cos(A)
        lean = P(0.02, -0.03, 0)
        v = np.stack([(rx + rr) * np.sin(A), -(ry + rr) * np.cos(A), zz], -1) + n + lean * (0.5 + 0.5 * i)
        put(v.reshape(-1, 3), np.concatenate([grid(nu, nv, True), np.stack([(nv - 1) * nu + np.arange(nu), (nv - 1) * nu + (np.arange(nu) + 1) % nu, (np.arange(nu) + 1) % nu, np.arange(nu)], 1)]), RED, "scarf", col=np.full((nu * nv, 3), 0.9), sharp=None, fix=True)


def torn(part, v, mat, name, thick):
    """Hang a sheet and really cut its rents out (the depth pass takes see-through cloth for whole)."""
    ob = put(v, part[1], None, name, uv=part[2], sharp=None)
    m = ob.modifiers.new("fine", "SUBSURF")
    m.levels = m.render_levels = 2
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    img = next(n.image for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeTexImage")
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[..., 3]
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 4, 2).mean(1)
    bare = a[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)] < 0.5
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(bare)[0]], context="FACES")
    bmesh.ops.smooth_vert(bm, verts=[x for x in bm.verts if x.is_boundary], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(me)
    bm.free()
    me.materials.clear()
    ob = K.link(me, mat)
    t = ob.modifiers.new("thick", "SOLIDIFY")
    t.thickness = thick
    return ob


def garments(R):
    s = Solids()
    s.limb(J["pelvis"], J["chest"], 0.15, 0.17)
    s.limb(J["chest"], J["neck"], 0.17, 0.09)
    s.ball(J["pelvis"], (0.17, 0.145, 0.13))
    for q in "RL":
        s.limb(J["hip" + q], J["kn" + q], 0.098, 0.07)
        s.limb(J["kn" + q], J["an" + q], 0.07, 0.05)
        s.limb(J["sh" + q], J["el" + q], 0.076, 0.055)
        s.limb(J["el" + q], J["ha" + q], 0.055, 0.04)
    v, f = s.melt(1.0, 0.02, 7000, lambda v, n: v)
    hull = put(v, f, None, "hull")
    ground = put(P(-6, -4, 0.02, 6, -4, 0.02, 6, 4, 0.02, -6, 4, 0.02).reshape(4, 3), np.array([[0, 1, 2, 3]]), None, "floor")
    legs = [hakama_leg("R"), hakama_leg("L")]
    out = drape(legs, [hull, ground], frames=34, wind=(-60, 5, 0), gust=12, stiff=7, gap=0.008, mass=0.25, tag="hakama")
    for p, v in zip(legs, out):
        n = len(v)
        S = 1 - p[2][:, 1]
        t = 0.75 + 0.4 * fbm(v, 5.0, 3, 2)
        hang(p, v, HAKAMA, "hakama", col=np.repeat(t[:, None], 3, 1), mask=np.stack([S * 0, S * 0, 0.8 * smooth(S, 0.72, 1.0)], 1), thick=0.004)
    K.say("hakama")
    sl = [sleeve("R"), sleeve("L")]
    out = drape(sl, [hull], frames=34, wind=(-90, 10, 10), gust=20, stiff=4, gap=0.007, mass=0.2, tag="sleeves")
    for p, v in zip(sl, out):
        torn(p, v, ROBE, "sleeve", thick=0.004)
    # The trousers now carry the tails of the robe.
    over = [bpy.data.objects.new("o", o.data) for o in bpy.data.objects if o.name.startswith("hakama")]
    for o in over:
        bpy.context.scene.collection.objects.link(o)
    tails = [tail(-0.8, 0.5, 0.6, 1, R, 0.3), tail(0.8, 2.3, 0.75, 2, R, 0.4), tail(2.1, 3.9, 1.1, 3, R, 0.95, lift=0.45), tail(3.7, 5.35, 1.0, 5, R, 0.9, lift=0.4)]
    out = drape(tails, [hull, *over, ground], frames=26, wind=(-150, 5, 30), gust=30, stiff=4, gap=0.008, mass=0.2, gravity=0.6, tag="tails")
    for p, v in zip(tails, out):
        torn(p, v, ROBE, "tail", thick=0.003)
    n = J["neck"]
    rib = [scarf_tail(n + P(-0.09, 0.09, 0.03), 1.75, 0.12, 0.4, 0.1, 0.06, 0.4, 44, 170), scarf_tail(n + P(-0.1, 0.05, 0.0), 1.45, 0.08, 0.2, -0.1, -0.1, 2.0, 22, 140)]
    out = drape(rib, [hull], frames=26, wind=(-150, 10, 25), gust=45, stiff=3, gap=0.008, mass=0.15, gravity=0.35, tag="scarf")
    for p, v in zip(rib, out):
        torn(p, v, REDTORN, "scarf", 0.0015)
    for o in (hull, ground, *over):
        bpy.data.objects.remove(o)
    K.say("cloth")


# ---------------------------------------------------------------- the place


def hash_(a, s):
    a = np.asarray(a, float)
    return np.modf(np.abs(np.sin(a * 127.1 + s * 311.7) * 43758.5453))[0]


ROAD = lambda y: 0.0 + 0.9 * np.sin(np.clip(y, 0, None) * 0.05) * -1.2  # its middle, bending toward the moon


def ground():
    """Old flags under a finger of water; earth, moss and litter beside them."""
    x = np.concatenate([np.linspace(-26, -4.6, 90), np.linspace(-4.5, 4.5, 620), np.linspace(4.6, 26, 90)])
    y = np.concatenate([np.linspace(-6, 5, 720), np.linspace(5.05, 70, 420)])
    X, Y = np.meshgrid(x, y)
    p = np.stack([X, Y, X * 0], -1)
    cx = X - ROAD(Y)
    row = np.floor(Y / 0.62 + 0.12 * fbm(p, 0.6, 2, 3))
    fy = Y / 0.62 + 0.12 * fbm(p, 0.6, 2, 3) - row
    wid = 0.75 + 0.5 * hash_(row, 3)
    c = np.floor((cx + hash_(row, 0) * 1.7) / wid)
    fx = (cx + hash_(row, 0) * 1.7) / wid - c
    e = np.minimum(np.minimum(fx, 1 - fx) * wid, np.minimum(fy, 1 - fy) * 0.62) + 0.035 * fbm(p, 4.0, 3, 6)
    own = hash_(row * 31 + c, 7)
    joint = 1 - smooth(e, 0.004, 0.05)
    flag = -0.003 + 0.024 * (own - 0.55) - 0.05 * joint + 0.012 * fbm(p, 1.6, 4, 2) - 0.03 * np.clip(ridged(p, 0.9, 3, 8) - 0.74, 0, 1) * 4 + 0.03 * fbm(p, 0.35, 2, 12)
    side = smooth(np.abs(cx) + 0.5 * fbm(p, 0.8, 3, 9), 2.1, 2.75)
    earth = 0.02 + 0.09 * smooth(np.abs(cx), 2.2, 3.4) + 0.11 * fbm(p, 0.7, 5, 21) + 0.9 * smooth(np.abs(cx), 5, 20) * (0.7 + fbm(p, 0.12, 3, 5))
    z = flag * (1 - side) + earth * side
    lo, hi = np.array(srgb(0x24282B)), np.array(srgb(0x7E8484))
    t = np.clip(0.3 + 0.5 * own + 0.6 * fbm(p, 2.2, 4, 3) - 0.6 * joint, 0, 1)[..., None]
    col = (lo + (hi - lo) * t) * (1 - side[..., None]) + np.array(srgb(0x2A2A20)) * side[..., None] * (0.8 + 0.8 * fbm(p, 2.0, 4, 4))[..., None]
    wet = 1 - smooth(z, 0.0, 0.03)
    put(np.stack([X, Y, z], -1).reshape(-1, 3), grid(len(x), len(y), False), STONE, "ground", col=col.reshape(-1, 3), mask=np.stack([X * 0, X * 0, wet * 0.8], -1).reshape(-1, 3), sharp=None)
    put(P(-26, -6, 0, 26, -6, 0, 26, 70, 0, -26, 70, 0).reshape(4, 3), np.array([[0, 1, 2, 3]]), WATER, "water")
    # Stones and roots by the way.
    rnd = np.random.default_rng(5)
    rocks = [K.block((0.7, 0.5, 0.42), 60 + i, 0.09, 12, (0x23282A, 0x6A706F)) for i in range(5)]
    for m in rocks:
        m.materials.append(STONE)
    for i in range(70):
        yy = rnd.uniform(-3.4, 26)
        xx = ROAD(yy) + rnd.choice([-1, 1]) * rnd.uniform(2.2, 4.6)
        s = rnd.uniform(0.25, 1.1)
        K.link(rocks[i % 5], None, (xx, yy, 0.03), rot(rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), rnd.uniform(0, 6)), (s, s, s * rnd.uniform(0.6, 1)))


def leaves(at, dirs, L, W, droop, cols, name="leaves"):
    """Bamboo leaves as one mesh: slender blades with a keel, bending under their weight."""
    n = len(at)
    t = np.array([0, 0.18, 0.5, 0.8, 1.0])
    w = np.array([0.1, 0.85, 1.0, 0.55, 0.0])
    d = unit(dirs)
    s = unit(np.cross(d, P(0.05, 0.03, 1)))
    nn = np.cross(s, d)
    L, W, droop = (np.broadcast_to(np.asarray(q, float), (n,)) for q in (L, W, droop))
    mid = at[:, None] + d[:, None] * (t[None, :, None] * L[:, None, None]) - P(0, 0, 1) * ((t[None] ** 2) * (L * droop)[:, None])[..., None]
    off = s[:, None] * (w[None, :, None] * W[:, None, None] * 0.5) + nn[:, None] * (w[None, :, None] * W[:, None, None] * 0.16)
    off2 = -s[:, None] * (w[None, :, None] * W[:, None, None] * 0.5) + nn[:, None] * (w[None, :, None] * W[:, None, None] * 0.16)
    v = np.stack([mid + off, mid, mid + off2], 2).reshape(n, 15, 3)
    f = []
    for i in range(4):
        for j in range(2):
            f.append([i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3])
    f = (np.array(f)[None] + (np.arange(n) * 15)[:, None, None]).reshape(-1, 4)
    c = np.repeat(np.asarray(cols), 15, 0)
    return K.mesh(name, v.reshape(-1, 3), f, col=c, sharp=None)


GREENS = [srgb(c) for c in (0x3E5A3A, 0x55704A, 0x2E4A3C, 0x6E7C4C)]


def cane(seed, H=12.0, r=0.045, cut=None, pal=(0x3F5A46, 0x8FA68A), crown=True, leafy=1.0, low=2.2):
    """One stalk: internodes, the white bloom under every ring, twigs and leaves above. cut: a slant through its top."""
    rnd = np.random.default_rng(seed)
    node = [0.0]
    while node[-1] < H:
        node.append(node[-1] + (0.2 + 0.16 * min(node[-1] / 3, 1)) * rnd.uniform(0.9, 1.1) * r / 0.045)
    node = np.array(node)
    off = np.array([-0.022, -0.009, -0.003, 0.003, 0.012, 0.04, 0.12]) * r / 0.045
    prof = np.array([0.0, 0.03, 0.14, 0.05, 0.09, 0.0, -0.03])
    white = np.array([1.0, 0.8, 0.1, 0.0, 0.15, 0.35, 0.1])
    z = (node[1:, None] + off[None]).ravel()
    pr, wh = np.tile(prof, len(node) - 1), np.tile(white, len(node) - 1)
    keep_ = z < H - 0.02
    z, pr, wh = np.concatenate([[-0.25], z[keep_], [H]]), np.concatenate([[0], pr[keep_], [0]]), np.concatenate([[0], wh[keep_], [0]])
    sides = 24
    a = np.linspace(0, math.tau, sides, endpoint=False)
    rad = r * (1 + pr) * (1 - (0.72 * (z / H) ** 1.8 if cut is None else 0))
    b, th = rnd.uniform(-1, 1) * 0.9, rnd.uniform(0, math.tau)
    bend = lambda q: np.stack([0 * q + math.cos(th) * b * (np.clip(q, 0, None) / 12) ** 2.4 * 1.6, math.sin(th) * b * (np.clip(q, 0, None) / 12) ** 2.4 * 1.6], -1)
    c = bend(z)
    A, Z = np.meshgrid(a, z)
    v = np.stack([c[:, None, 0] + rad[:, None] * np.cos(A), c[:, None, 1] + rad[:, None] * np.sin(A), Z], -1)
    if cut is not None:
        v[-1, :, 2] += cut * np.cos(a) * r * (1 if cut else 0)
        v[-2, :, 2] = np.minimum(v[-2, :, 2], v[-1, :, 2] - 0.01)
    lo, hi = np.array(srgb(pal[0])), np.array(srgb(pal[1]))
    col = lo + (hi - lo) * np.clip(0.35 + 0.8 * wh + 0.15 * (hash_(np.arange(len(z)) // 7, seed) - 0.5), 0, 1)[:, None]
    col = np.repeat(col[:, None], sides, 1).reshape(-1, 3)
    faces = [grid(sides, len(z), True)]
    me = K.mesh("cane", v.reshape(-1, 3), faces, col=col, sharp=None)
    me.materials.append(CANE)
    out = [me]
    if cut is not None:  # the wall of the stalk, pale and wet, and the hollow
        rim = v[-1]
        mid = np.array([*c[-1], H])
        inner = mid + (rim - mid) * 0.72
        deep = inner - P(0, 0, 0.09)
        w = np.concatenate([rim + P(0, 0, 0.0006), inner + P(0, 0, 0.0006), deep, [mid - P(0, 0, 0.09)]])
        i = np.arange(sides)
        n = (i + 1) % sides
        me2 = K.mesh("cut", w, [np.stack([i, n, n + sides, i + sides], 1), np.stack([i + sides, n + sides, n + 2 * sides, i + 2 * sides], 1), np.stack([i + 2 * sides, n + 2 * sides, np.full(sides, 3 * sides)], 1)], col=np.concatenate([np.ones((sides, 3)), np.ones((sides, 3)) * 0.85, np.ones((sides + 1, 3)) * 0.2]), sharp=20)
        me2.materials.append(CUT)
        out.append(me2)
    if crown and leafy:
        at, dr, tw = [], [], []
        for q in node[(node > low) & (node < H)]:
            for _ in range(2):
                if rnd.random() > 0.35 + 0.6 * smooth(q, low, low + 3.5):
                    continue
                t = rnd.uniform(0, math.tau)
                L = rnd.uniform(0.5, 1.35) * (1 - 0.4 * q / H)
                o = P(math.cos(t), math.sin(t), rnd.uniform(0.35, 0.9))
                base = P(*bend(np.array(q)), q)
                s = np.linspace(0, 1, 7)[:, None]
                pth = base + unit(o) * s * L - P(0, 0, 0.45) * s ** 2 * L + P(-0.12, 0, 0) * s ** 2 * L
                tw.append((pth, 0.0045))
                for j in range(int(15 * leafy)):
                    k = rnd.uniform(0.3, 1.0)
                    at.append(np.array([np.interp(k, s[:, 0], pth[:, m]) for m in range(3)]))
                    dr.append(unit(o * (1, 1, 0.1)) * 0.6 + rnd.normal(0, 0.5, 3) + P(-0.45, 0, -0.35))
        if tw:
            ob = strands(tw, CANE, "twigs")
            tm = ob.data
            tm.color_attributes["Col"].data.foreach_set("color", np.tile(np.append(np.array(srgb(0x4E5E3C)), 1).astype(np.float32), len(tm.vertices)))
            bpy.data.objects.remove(ob)
            out.append(tm)
            n = len(at)
            g = np.array(GREENS)[rnd.integers(0, 4, n)] * rnd.uniform(0.6, 1.3, (n, 1))
            lm = leaves(np.array(at), np.array(dr), rnd.uniform(0.1, 0.2, n), rnd.uniform(0.014, 0.024, n), rnd.uniform(0.1, 0.5, n), g)
            lm.materials.append(LEAF)
            out.append(lm)
    return out


CAM = P(0.05, -6.9, 0.95)


def grove():
    rnd = np.random.default_rng(19)
    pals = [(0x33493F, 0x8DA592), (0x44604A, 0xA2B596), (0x25352F, 0x6D8478), (0x6A7C62, 0xC2CCAE)]
    kinds = [cane(40 + i, rnd.uniform(10, 14), 0.045, pal=pals[i % 4], leafy=0.9, low=2.4 + (i % 3)) for i in range(10)]

    def stand(k, x, y, s=1.0, lean=(0.0, 0.0), z=-0.03):
        for m in k:
            K.link(m, None, (x, y, z), rot(lean[0], lean[1], 0) @ rot(0, 0, rnd.uniform(0, 6)), (s, s, 1.0 if s < 1.3 else 1.1))

    n = 0
    taken = []
    while n < 430:
        y = -3.5 + 62 * rnd.random() ** 1.5
        x = rnd.uniform(-0.75, 0.75) * (y - CAM[1]) + CAM[0]
        if abs(x - ROAD(y)) < 2.5 + 0.02 * y or abs(x) > 26:
            continue
        az = math.atan2(x - CAM[0], y - CAM[1])
        moon = abs(az + 0.075)
        want = 1.0
        if y > 5:
            want = 0.03 + 0.97 * smooth(moon, 0.12, 0.26)
        if 0.05 < az < 0.41:
            want *= 0.015 if y < 40 else 0.05
        if y < 2 and abs(az) < 0.36:
            want = 0
        if rnd.random() > want or any(math.hypot(x - a, y - b) < 0.28 for a, b in taken[-90:]):
            continue
        taken.append((x, y))
        n += 1
        stand(kinds[rnd.integers(10)], x, y, rnd.uniform(0.7, 1.5), (rnd.normal(0, 0.035), rnd.normal(-0.02, 0.04)))
    # Three that cross the moon, thin and far; two great ones close by the lens.
    for x, y, s in ((-1.9, 13, 0.8), (-3.4, 19, 1.0), (4.0, 10.5, 0.85)):
        stand(kinds[2], x, y, s, (0, rnd.normal(0, 0.03)))
    for x, y, s in ((-2.95, -2.2, 1.7), (2.75, -2.75, 1.55)):
        stand(kinds[2], x, y, s, (0, 0.03 if x < 0 else -0.045))
    # A far belt of it at the foot of the cliff.
    for i in range(80):
        x, y = rnd.uniform(-4, 30), rnd.uniform(46, 66)
        for m in kinds[rnd.integers(10)]:
            K.link(m, None, (x, y, 0), rot(rnd.normal(0, 0.05), rnd.normal(-0.03, 0.05), rnd.uniform(0, 6)), (0.8, 0.8, rnd.uniform(0.3, 0.6)))
    # One stroke went through these: the cuts lie on a single slanting line.
    for i, (x, y) in enumerate(((1.95, 1.6), (2.25, 2.3), (2.62, 1.3), (2.95, 2.7), (3.35, 1.9), (-2.35, 2.2), (-2.8, 1.4), (-3.2, 2.9))):
        h = (0.72 + 0.34 * (x - 1.9)) if x > 0 else 0.62 + 0.3 * (-2.3 - x)
        r = rnd.uniform(0.04, 0.062)
        for m in cane(80 + i, h, r, cut=1.35, pal=pals[i % 2], crown=False):
            K.link(m, None, (x, y, -0.02), rot(rnd.normal(0, 0.03), rnd.normal(0, 0.03), 0.0))
    # And what fell.
    for i, (x, y, z, tilt, turn, L) in enumerate(((2.9, 0.9, 0.1, 1.5, 0.35, 2.6), (3.6, 1.4, 0.2, 1.42, -0.3, 3.4), (-3.1, 0.7, 0.12, 1.5, 2.7, 2.4), (1.7, 5.4, 0.08, 1.53, 0.9, 3.0))):
        for m in cane(95 + i, L, 0.05, cut=1.2, pal=pals[(i + 1) % 2], leafy=0.0):
            K.link(m, None, (x, y, z), rot(0, 0, turn) @ rot(0, tilt, 0))
    # Litter on the ground, leaves on the water, and those still falling.
    n = 9000
    y = -4.5 + 26 * rnd.random(n) ** 1.6
    x = ROAD(y) + rnd.choice([-1, 1], n) * np.where(rnd.random(n) < 0.12, rnd.uniform(0, 2.3, n), 2.1 + 5 * rnd.random(n) ** 1.4)
    out = np.abs(x - ROAD(y))
    z = 0.006 + 0.1 * smooth(out, 2.1, 3.4) + rnd.uniform(0, 0.05, n) * (out > 2.4)
    a = rnd.uniform(0, math.tau, n)
    pale = np.array([srgb(c) for c in (0x8A8054, 0x6A6038, 0xA89A6A, 0x4C5A3A)])[rnd.integers(0, 4, n)] * rnd.uniform(0.5, 1.2, (n, 1))
    K.link(leaves(np.stack([x, y, z], 1), np.stack([np.cos(a), np.sin(a), rnd.normal(0, 0.12, n)], 1), rnd.uniform(0.09, 0.17, n), rnd.uniform(0.012, 0.022, n), 0.0, pale), LEAF)
    n = 230
    y = CAM[1] + 2.6 + 15 * rnd.random(n) ** 1.3
    x = CAM[0] + (y - CAM[1]) * rnd.uniform(-0.55, 0.55, n)
    z = 0.15 + rnd.random(n) * 0.6 * (y - CAM[1])
    d = rnd.normal(0, 1, (n, 3)) + P(-0.8, 0, -0.3)
    c = np.array([srgb(c) for c in (0x9AA070, 0x6F8658, 0xC0B888)])[rnd.integers(0, 3, n)]
    K.link(leaves(np.stack([x, y, z], 1), d, rnd.uniform(0.07, 0.13, n), rnd.uniform(0.013, 0.02, n), rnd.uniform(-0.4, 0.4, n), c), LEAF)
    # Dwarf bamboo and grass along the edge.
    n = 9000
    k = rnd.integers(0, 420, n)
    cy = -4.0 + 30 * rnd.random(420) ** 1.5
    cx = ROAD(cy) + rnd.choice([-1, 1], 420) * (2.35 + 3.5 * rnd.random(420) ** 1.5)
    a = rnd.uniform(0, math.tau, n)
    at = np.stack([cx[k] + rnd.normal(0, 0.09, n), cy[k] + rnd.normal(0, 0.09, n), 0.05 + 0 * a], 1)
    d = np.stack([np.cos(a) * 0.45 - 0.25, np.sin(a) * 0.45, 0.6 + rnd.random(n)], 1)
    g = np.array(GREENS)[rnd.integers(0, 4, n)] * rnd.uniform(0.4, 1.1, (n, 1))
    K.link(leaves(at, d, rnd.uniform(0.18, 0.5, n) * (0.5 + hash_(k, 3)), rnd.uniform(0.008, 0.018, n), rnd.uniform(0.2, 0.9, n), g), LEAF)


def lanterns():
    for i, (x, y, z, s) in enumerate(((4.3, 13.5, 2.0, 1.0), (-8.6, 21.5, 2.3, 1.0), (5.2, 24, 2.6, 1.1), (-8.0, 31, 2.5, 1.2), (8.8, 27, 3.0, 1.2))):
        lathe([(0.05, -0.2), (0.12, -0.19), (0.17, -0.1), (0.18, 0.0), (0.17, 0.1), (0.12, 0.19), (0.05, 0.2)], LANTERN, (x, y, z), sides=40, smoothing=60)
        for u in (-0.2, 0.2):
            lathe([(0.075, u - 0.018), (0.08, u), (0.075, u + 0.018)], DARK, (x, y, z), sides=24)
        tube([P(x + 0.35, y, -0.1), P(x + 0.33, y, z + 0.4)], 0.035, DARK, 10)
        tube([P(x + 0.45, y, z + 0.33), P(x - 0.1, y, z + 0.36)], 0.022, DARK, 8)
        tube([P(x, y, z + 0.35), P(x, y, z + 0.2)], 0.008, DARK, 6)
        K.lamp("POINT", (x, y - 0.3, z), (x, y, 0), 28, 0xFF9A4A, 0.15)


def cliff():
    """The faces of the village's masters, eyes closed; the last one hacked away."""
    x0, x1, H = -6.0, 78.0, 50.0
    nu, nv = 1000, 640
    X, Z = np.meshgrid(np.linspace(x0, x1, nu), np.linspace(-4, H, nv))
    q = np.stack([X, Z, X * 0], -1)
    top = 33 + 5 * fbm(np.stack([X, X * 0, X * 0], -1), 0.07, 4, 3) - 20 * (1 - smooth(X, 2, 16)) + 3 * np.floor(3 * fbm(np.stack([X, X * 0 + 5, X * 0], -1), 0.12, 2, 8)) / 3
    # Rock: columns, ledges, cracks.
    d = 2.4 * ridged(q * (1, 0.28, 1), 0.075, 5, 4) + 1.0 * fbm(q, 0.3, 5, 6)
    st = (Z / 5.5 + 0.8 * fbm(q, 0.05, 2, 9)) % 1
    d = d + 0.7 * smooth(st, 0.0, 0.12) - 0.7 * st
    cav = np.zeros_like(X)
    g2 = lambda a, b: np.exp(-(a * a + b * b))

    def face(cx, cz, s, turn, kind):
        """Relief of a face about 2 s high, out of the wall."""
        nonlocal d, cav
        x, z = (X - cx) / s, (Z - cz) / s
        c_, s_ = math.cos(turn), math.sin(turn)
        x, z = x * c_ + z * s_, -x * s_ + z * c_
        ax = np.abs(x)
        jaw = np.where(z > 0, 0.68, 0.68 - 0.3 * smooth(-z, 0.25, 1.0))
        r2 = (x / jaw) ** 2 + (z / 1.02) ** 2
        body = np.sqrt(np.clip(1 - r2, 0, 1)) * 0.52
        f = body
        f = f + 0.075 * np.exp(-(((z - 0.27 - 0.05 * np.cos(x * 4)) / 0.075) ** 2)) * (1 - smooth(ax, 0.42, 0.56)) * smooth(ax, 0.02, 0.12)
        sock = g2((ax - 0.26) / 0.17, (z - 0.12) / 0.11)
        f = f - 0.13 * sock
        lid = np.clip(1 - ((ax - 0.265) / 0.155) ** 2 - ((z - 0.105) / 0.082) ** 2, 0, 1) ** 0.5
        f = f + 0.1 * lid
        line = np.exp(-(((z - 0.062 + 0.045 * (1 - ((ax - 0.265) / 0.155) ** 2)) / 0.013) ** 2)) * (np.abs(ax - 0.265) < 0.16)
        nose = np.clip(1 - ax / (0.055 + 0.085 * smooth(-z, -0.22, 0.2)), 0, 1) ** 0.7 * smooth(-z, -0.32, 0.16) * (1 - smooth(-z, 0.2, 0.235))
        f = f + 0.23 * nose
        f = f + 0.05 * g2((ax - 0.115) / 0.05, (z + 0.165) / 0.05)
        f = f + 0.05 * g2((ax - 0.4) / 0.14, (z + 0.08) / 0.12)  # cheek bones
        f = f - 0.03 * np.exp(-(((ax - 0.2 - 0.35 * (-z - 0.2)) / 0.03) ** 2)) * smooth(-z, 0.16, 0.24) * (1 - smooth(-z, 0.45, 0.55))
        up, lo_ = g2(x / 0.19, (z + 0.375) / 0.035), g2(x / 0.16, (z + 0.465) / 0.045)
        f = f + 0.055 * up + 0.065 * lo_
        mouth = np.exp(-(((z + 0.42 - 0.02 * np.cos(x * 9)) / 0.014) ** 2)) * (ax < 0.22)
        f = f + 0.09 * g2(x / 0.17, (z + 0.72) / 0.12)  # chin
        dark = np.clip(line + mouth + sock * 0.25, 0, 1)
        f = f - 0.05 * line - 0.05 * mouth
        inside = 1 - smooth(r2, 0.93, 1.02)
        # What each one wore.
        an = np.arctan2(x, z - 0.05)
        rq = np.sqrt((x / 0.72) ** 2 + ((z - 0.03) / 1.08) ** 2)
        wide_ = 0.34 + 0.12 * np.cos(an) + 0.12 * fbm(np.stack([np.cos(an), np.sin(an), x * 0 + kind], -1), 1.2, 3, 3)
        k_ = (rq - 0.96) / wide_
        hood = np.clip(k_ / 0.12, 0, 1) * np.sqrt(np.clip(1 - np.clip(k_, 0, 1) ** 2, 0, 1)) * (k_ > 0)
        # A cowl that falls in folds to the shoulders, worn through in places.
        extra = hood * (0.4 + 0.05 * np.cos(rq * 34 + 3 * np.sin(an * 3 + kind)) + 0.2 * fbm(np.stack([x, z, x * 0 + kind], -1), 1.6, 4, 3)) * (1 - 0.8 * smooth(fbm(np.stack([x, z, x * 0 + kind + 9], -1), 1.3, 4, 5), 0.12, 0.3))
        if kind == 1:  # a small sun between the brows, a cord across them
            bnd = np.exp(-(((z - 0.5 + 0.1 * ax ** 2) / 0.022) ** 2)) * (r2 < 1)
            f = f + 0.03 * bnd * (0.7 + 0.3 * np.cos(x * 90)) + 0.05 * np.clip(1 - np.hypot(x, z - 0.5) / 0.085, 0, 1) ** 0.4
        if kind == 2:  # an old one: furrows and a beard
            f = f + 0.018 * np.cos(z * 60) * smooth(z, 0.42, 0.5) * (1 - smooth(z, 0.75, 0.85)) * (ax < 0.4)
            beard = (1 - smooth(ax, 0.24, 0.42 + 0.1 * z)) * smooth(-z, 0.52, 0.62) * (1 - smooth(-z, 1.25, 1.5))
            f = np.where(z < -0.5, np.maximum(f, 0.33 * beard + 0.03 * np.cos(x * 42 + 2 * np.sin(z * 4)) * beard), f)
            inside = np.maximum(inside, beard)
        if kind == 3:  # hacked off: a flat scar, driven in by picks
            n = fbm(np.stack([x, z, x * 0], -1), 2.6, 5, 7)
            a = x * 0.55 + z * 0.84
            strokes = np.abs(((a * 17 + 1.6 * fbm(np.stack([x, z, x * 0 + 2], -1), 2.0, 3, 5)) % 1) - 0.5)
            b_ = -x * 0.8 + z * 0.6
            cross = np.abs(((b_ * 9 + 1.5 * fbm(np.stack([x, z, x * 0 + 4], -1), 2.0, 3, 6)) % 1) - 0.5)
            flat = 0.1 + 0.07 * n + 0.07 * strokes + 0.05 * cross
            keep = smooth(z + 0.25 * n, 0.74, 0.8)
            chinl = smooth(-z + 0.2 * n, 0.8, 0.86)
            for (u0, w0, k) in ((0.12, 0.04, 0.9), (-0.32, 0.03, 0.75), (0.5, 0.035, 1.1)):  # three long gashes
                dd = np.abs((x - u0) - k * 0.45 * z)
                flat = flat - 0.17 * np.exp(-((dd / w0) ** 2)) * (np.abs(z) < 0.72)
            m = np.clip(keep + chinl, 0, 1)
            f = f * m + flat * (1 - m)
            dark = dark * m + 0.0
            cav -= 0.5 * inside * (1 - m) * (r2 < 1)  # fresh stone is paler
        rel = f * inside + extra * (1 - inside)
        zone = np.clip(np.maximum(inside, smooth(hood, 0.0, 0.25)), 0, 1)
        d = d * (1 - 0.86 * zone) + (rel * s * 1.0 + 1.6) * zone
        cav += np.clip(dark, 0, 1) * inside

    face(22.5, 21.5, 10.0, 0.03, 1)
    face(41.5, 20.0, 9.6, -0.04, 3)
    face(60.0, 21.0, 9.8, 0.02, 2)
    d = d + 0.25 * fbm(q, 0.8, 4, 12) - 0.5 * np.clip(ridged(q, 0.16, 4, 14) - 0.76, 0, 1) * 5
    over = np.clip(Z - top, 0, None)
    y = -d + over * 6.0
    Zz = np.minimum(Z, top + 0.15 * over)
    t = np.clip(0.5 + 0.7 * fbm(q, 0.25, 5, 17) - 0.6 * cav, 0.02, 1.4)[..., None]
    col = np.array(srgb(0x2E3638)) + (np.array(srgb(0x99A19D)) - np.array(srgb(0x2E3638))) * t
    # Water has run down it for a hundred years.
    run = smooth(fbm(q * (1, 0.06, 1), 0.5, 4, 19), 0.05, 0.35)[..., None]
    col = col * (1 - 0.45 * run)
    v = np.stack([X * 0 + X, y, Zz], -1).reshape(-1, 3)
    R = rot(0, 0, -0.30)
    v = v @ R.T + P(-6.0, 125.0, -1.0)
    put(v, grid(nu, nv, False), CLIFF, "cliff", col=col.reshape(-1, 3), sharp=None)


# ---------------------------------------------------------------- the picture


def build():
    mats()
    skin, R = torso()
    dress(skin, R)
    arms()
    feet()
    head()
    neck_wrap()
    sword()
    K.say("figure")
    if "cloth" not in SKIP:
        garments(R)
    c = bpy.data.collections.new("figure")  # what the near lamps may touch
    c.use_fake_user = True
    for o in bpy.context.scene.collection.objects:
        c.objects.link(o)
    ground()
    if "grove" not in SKIP:
        grove()
        lanterns()
        K.say("grove")
    if "cliff" not in SKIP:
        cliff()
    K.keep("blade")


class Night(K.Sky):
    """The sky with a moon that has a face of its own."""

    size = 0.098
    moon = 1.0

    def disc_(self, d, soft=0.012):
        m = self.sun
        ex = unit(np.cross(m, P(0, 0, 1)))
        ey = np.cross(ex, m)
        u, v = (d @ ex) / self.size, (d @ ey) / self.size
        r = np.where(d @ m > 0, np.hypot(u, v), 9)
        p = np.stack([u, v, u * 0], -1)
        sea = smooth(fbm(p + 0.3 * fbm(p, 2.0, 3, 4)[..., None], 1.1, 5, 13), -0.02, 0.3)
        pit = np.clip(ridged(p, 3.2, 4, 6) - 0.62, 0, 1)
        t = 1.0 - 0.55 * sea + 0.25 * pit + 0.06 * fbm(p, 6.0, 4, 3)
        t = t * (0.8 + 0.2 * np.sqrt(np.clip(1 - r * r, 0, 1)))
        return (1 - smooth(r, 1 - soft, 1 + soft)) * t, r

    def __call__(self, d):
        m, r = self.disc_(d)
        col = super().__call__(d)
        return col * (1 - np.clip(m, 0, 1) * 0.6)[..., None] + np.array(srgb(0xF1F4E6)) * (m * self.moon)[..., None]


if not K.reuse("blade"):
    build()

sky = Night(MOON, zenith=0x0C1A2B, high=0x1F3D4C, low=0x4F7880, around=0x6E989C, lit=0x7D9EA6, shade=0x1B2C38, clouds=0.42, scale=0.6, seed=6, power=0.62, stars=0.5, spread=7.0)
Night.moon = 2.4
sky.light(0.85, 0)
Night.moon = 1.0
K.lamp("SUN", tuple(unit(P(-0.3, 1.0, 0.62)) * 40), (0, 0, 0), 5.0, 0xCFE6F2, 0.02)
# Mist lit by the moon throws a soft, cold light back on the figure, most from the left.
for l in (
    K.lamp("AREA", (-3.4, -1.7, 2.7), (0, 0, 1.0), 260 if VIEW == "wide" else 420, 0xC6DEE8, 0.9 if VIEW == "wide" else 0.5),
    K.lamp("AREA", (-1.2, -6.0, 2.6), (0, 0, 1.1), 110 if VIEW == "wide" else 38, 0xA9D0E2, 2.4),
    K.lamp("AREA", (3.6, -0.9, 1.9), (0.1, 0, 1.0), 60, 0xBFD6DC, 0.9),
):
    l.light_linking.receiver_collection = bpy.data.collections["figure"]
K.lamp("AREA", (-1.5, -7.5, 5.0), (0, 2, 0), 160, 0x9CC4D4, 4.0)
# The faces stand out of the dark by a raking light of their own.
K.lamp("AREA", (-36, 78, 64), (28, 118, 18), 330000, 0xBFDDE6, 14)

if VIEW == "wide":
    K.camera(tuple(CAM), (0.02, 0, 1.32), 33)
elif VIEW == "cliff":
    for o in bpy.data.objects:
        if o.name.startswith(("cane", "twig", "leaves")):
            o.hide_render = True
    K.camera(tuple(CAM), (3.0, 0, 1.9), 60)
else:
    K.camera((0.5, -2.45, 1.12), (0.06, 0, 1.33), 45, focus=2.35, fstop=2.8)

moonfog = lambda d: sky.air(d) * sky.power * 1.15 + np.array(srgb(0xDCEBE6)) * (0.1 * np.exp(-(sky.disc_(d)[1] / 1.5) ** 2))[..., None]
K.shoot("blade-" + VIEW, sky, (1920, 1080), 110, fog=0.022, fog_height=2.6, fog_base=0.0, haze=0.0055 if VIEW == "wide" else 0.0045, patch=0.8, fog_color=moonfog, far=180.0,
        grade=dict(exposure=1.12, bloom=0.4, rays=0.22, rays_from=0.6, contrast=0.16 if VIEW == "wide" else 0.24, saturation=1.06, vignette=0.24, lift=(0.0, 0.006, 0.014)))
