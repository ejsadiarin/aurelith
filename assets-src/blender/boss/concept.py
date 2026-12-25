"""Shared tools for the boss concept pictures (#161). Import it from boss/<name>_concept.py.

These are sculpts for a still picture, not game models: physical materials in
Cycles, cloth that is really simulated, and sky and fog laid on afterwards from
the depth of every pixel. Metres, z up; a figure faces -y, its right is -x,
the camera stands at negative y and looks along +y.

What there is:
  put(v, f, mat, ...)            numpy arrays to an object
  plate / tube / lathe / block   forged plates, tapering tubes, turned shapes, hewn blocks
  Solids(...).melt               (from court) closed solids melted into one skin
  limb(a, b, front)              the frame of a limb, for plates along it
  steel, cloth, stone_mat, leather, mail, wood, glow   materials
  banner(...)                    a torn painted cloth as an image
  sheet, drape                   a cloth grid; run it through Blender's cloth solver (cached)
  hero(...)                      one of our own characters, posed, for scale
  Sky, shoot                     the sky (also lights the scene), the fog, the render
"""
import hashlib
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "world"))
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import kit
import post
import stone
from court import Solids  # noqa: F401  (for the boss scripts)
from kit import Graph, Sock, fbm, noise, ridged, smooth, srgb

ROOT = kit.ROOT
SHOTS = os.path.join(ROOT, ".shots", "concepts")
CACHE = os.path.join(SHOTS, "cache")
PI = math.pi
_t0 = time.time()


def say(*a):
    print(f"[{time.time() - _t0:6.1f}s]", *a, flush=True)


def arg(name, default=None, kind=str):
    """--name value after the `--` of the command line."""
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if f"--{name}" not in argv:
        return default
    i = argv.index(f"--{name}")
    return kind(argv[i + 1]) if i + 1 < len(argv) and not argv[i + 1].startswith("--") else True


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def reuse(name):
    """With --reuse: open the scene that `keep(name)` saved and return True, so only camera, light and hero are done again."""
    path = os.path.join(CACHE, name + ".blend")
    if arg("reuse") and os.path.exists(path):
        bpy.ops.wm.open_mainfile(filepath=path)
        return True
    return False


def keep(name):
    os.makedirs(CACHE, exist_ok=True)
    for im in bpy.data.images:
        if im.source == "GENERATED" and not im.packed_file:
            im.pack()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(CACHE, name + ".blend"), compress=False)


# ---------------------------------------------------------------- frames


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def rot(x=0.0, y=0.0, z=0.0):
    return np.array((Matrix.Rotation(z, 3, "Z") @ Matrix.Rotation(y, 3, "Y") @ Matrix.Rotation(x, 3, "X")))


def limb(a, b, front=(0, -1, 0)):
    """The turn of a limb from a (upper end) to b: local z runs up it, local -y looks to `front`."""
    z = unit(np.asarray(a, float) - np.asarray(b, float))
    y = -np.asarray(front, float)
    y = unit(y - z * (y @ z))
    return np.stack([np.cross(y, z), y, z], 1)


def curve(*pts, k=16):
    """Catmull-Rom through the points."""
    p = np.array(pts, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out, n = [], len(p) - 3
    for t in np.linspace(0, n - 1e-6, k):
        i = int(t)
        t -= i
        a, b, c, d = p[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


# ---------------------------------------------------------------- meshes


def mesh(name, v, f, col=None, mask=None, uv=None, sharp=38, fix=False):
    """col (N,3): paint. mask (N,3): r gilding, g wear on edges, b fire or wetness, as the material reads it."""
    me = bpy.data.meshes.new(name)
    v = np.asarray(v, np.float32)
    fs = f if isinstance(f, list) else [np.asarray(f, np.int32)]
    loops = np.concatenate([x.ravel() for x in fs]).astype(np.int32)
    sizes = np.concatenate([np.full(len(x), x.shape[1], np.int32) for x in fs])
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.ravel())
    me.loops.add(len(loops))
    me.loops.foreach_set("vertex_index", loops)
    me.polygons.add(len(sizes))
    me.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(sizes)[:-1]]).astype(np.int32))
    me.update(calc_edges=True)
    me.validate()
    if fix:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
    for key, val, base in (("Col", col, 1.0), ("Mask", mask, 0.0)):
        a = np.full((len(v), 4), base, np.float32)
        a[:, 3] = 1
        if val is not None:
            a[:, :3] = val
        me.color_attributes.new(key, "FLOAT_COLOR", "POINT").data.foreach_set("color", a.ravel())
    if uv is not None:
        idx = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", idx)
        me.uv_layers.new(name="UV").data.foreach_set("uv", np.asarray(uv, np.float32)[idx].ravel())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    if sharp:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    return me


def link(me, mat=None, at=(0, 0, 0), R=None, size=1.0):
    ob = bpy.data.objects.new(me.name, me)
    if mat is not None and not me.materials:
        me.materials.append(mat)
    S = np.diag(np.broadcast_to(np.asarray(size, float), (3,)))
    ob.matrix_world = Matrix.Translation(at) @ Matrix((np.eye(3) if R is None else R) @ S).to_4x4()
    bpy.context.scene.collection.objects.link(ob)
    return ob


def put(v, f, mat, name="part", at=(0, 0, 0), R=None, **kw):
    return link(mesh(name, v, f, **kw), mat, at, R)


def melted(solids, voxel, tris, wear, mat, name="melt", tone=None, mask=None, sharp=None):
    """Melt a Solids and put it down. wear(v, n) → v; tone(v, n) → (N,3) paint."""
    v, f = solids.melt(1.0, voxel, tris, wear or (lambda v, n: v))
    n = stone.normals(v, f)
    return put(v, f, mat, name, col=tone(v, n) if tone else None, mask=mask(v, n) if mask else None, sharp=sharp)


def plate(c, r, az, el, mat, R=None, thick=0.06, flare=0.0, roll=0.035, gild=0.09, nu=72, nv=44, seed=1, dent=0.018, scallop=0, keel=0.0, motif=None, relief=0.03, rivets=0, point=0.0):
    """A forged plate: a stretch of an ellipsoid with a real thickness, its rim rolled and gilded.

    c, R: centre and turn (see limb). r: the three radii. az: from the front (-y) toward +x. el: elevation.
    flare: how far the lower edge stands out. keel: a ridge down the middle. point: draws the lower edge to a point.
    scallop: waves along the lower edge. motif(U, V) → 0..1: a raised, gilded figure.
    """
    U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    A = az[0] + (az[1] - az[0]) * U
    low = np.zeros_like(U)
    if scallop:
        low += 0.2 * np.abs(np.sin(U * PI * scallop))
    if point:
        low -= point * (1 - np.abs(U * 2 - 1)) ** 1.3
    E = el[0] + (el[1] - el[0]) * (V + (1 - V) * low)
    d = np.stack([np.cos(E) * np.sin(A), -np.cos(E) * np.cos(A), np.sin(E)], -1)
    rr = np.array(r, float)
    nr = unit(d / rr)
    p = d * rr + nr * (flare * (1 - V) ** 2.2)[..., None]
    if keel:
        p = p + nr * (keel * np.exp(-np.abs(U - 0.5) / 0.09) * smooth(V, 0, 0.1))[..., None]
    # How far from the rim, in metres.
    lu = np.linalg.norm(np.diff(p, axis=1), axis=-1).sum(1).mean()
    lv = np.linalg.norm(np.diff(p, axis=0), axis=-1).sum(0).mean()
    around = abs(az[1] - az[0]) > math.tau - 0.02
    edge = np.minimum(np.full_like(U, 9) if around else np.minimum(U, 1 - U) * lu, np.minimum(V, 1 - V) * lv)
    rim = 1 - smooth(edge, gild * 0.8, gild)
    line = np.exp(-(((edge - gild * 1.45) / (gild * 0.13)) ** 2))
    q = (p + np.asarray(c) * 0.7) * 1.3 + seed * 3.1
    big = 1.0 / max(rr.max(), 0.05)
    h = roll * rim * np.sqrt(np.clip(1 - ((edge / gild) * 2 - 1) ** 2, 0, 1) * 0.75 + 0.25) - 0.4 * roll * line
    h = h + dent * 2 * fbm(q * big, 1.5, 3, seed) - 0.6 * dent * np.clip(ridged(q * big, 2.6, 3, seed + 4) - 0.72, 0, 1) * 6
    gold = rim.copy()
    if motif is not None:
        m = np.clip(motif(U, V), 0, 1)
        h = h + relief * m
        gold = np.maximum(gold, m)
    nick = np.clip(ridged(np.stack([U * lu * 2.2, V * lv * 2.2, U * 0 + seed], -1), 1.0, 2, seed + 9) - 0.62, 0, 1) * rim
    outer = (p + nr * (h - nick * roll * 3)[..., None]).reshape(-1, 3)
    inner = (p - nr * thick).reshape(-1, 3)
    N = nu * nv
    f = stone.grid_faces(nu, nv, False)
    ring = np.concatenate([np.arange(nu), np.arange(1, nv) * nu + nu - 1, (nv - 1) * nu + np.arange(nu - 2, -1, -1), np.arange(nv - 2, 0, -1) * nu])
    nx = np.roll(ring, -1)
    f = np.concatenate([f, f[:, ::-1] + N, np.stack([nx, ring, ring + N, nx + N], 1)])
    v = np.concatenate([outer, inner])
    tone = 0.75 + 0.5 * np.clip(0.5 + 0.6 * fbm(q, 1.6, 4, seed + 1), 0, 1)
    col = np.repeat(np.concatenate([tone.ravel(), tone.ravel() * 0.3])[:, None], 3, 1)
    mask = np.zeros((2 * N, 3))
    mask[:N, 0] = gold.ravel()
    mask[:N, 1] = np.clip(np.exp(-edge / (gild * 0.35)) + nick * 2, 0, 1).ravel()
    R = np.eye(3) if R is None else R
    ob = put(v, f, mat, "plate", c, R, col=col, mask=mask, fix=True)
    if rivets:
        u = (np.arange(rivets) + 0.5) / rivets
        iv = int(np.argmin(np.abs(np.linspace(0, 1, nv) * lv - gild * 2.1)))
        pts = (p + nr * (h + roll * 0.2)[..., None])[iv, np.clip((u * (nu - 1)).astype(int), 0, nu - 1)]
        studs(pts @ np.asarray(R).T + np.asarray(c), gild * 0.24, mat)
    return ob


_BALL = None


def studs(pts, r, mat, gilded=1.0):
    """Small round heads."""
    global _BALL
    if _BALL is None:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
        _BALL = np.array([x.co[:] for x in bm.verts]), np.array([[x.index for x in f.verts] for f in bm.faces])
        bm.free()
    bv, bf = _BALL
    pts = np.asarray(pts, float)
    v = (pts[:, None] + bv[None] * r).reshape(-1, 3)
    f = (np.arange(len(pts))[:, None, None] * len(bv) + bf[None]).reshape(-1, 3)
    return put(v, f, mat, "studs", mask=np.tile((gilded, 0.4, 0.0), (len(v), 1)))


def tube(path, rad, mat, sides=16, flat=1.0, rough=0.0, seed=0, gilded=0.0, twist=0.0, flutes=0, name="tube", tone=1.0):
    """A tapering tube along a path: poles, horns, straps, chains, ropes (flutes + twist)."""
    P = np.asarray(path, float)
    k = len(P)
    rad = np.broadcast_to(np.asarray(rad, float), (k,))
    T = unit(np.gradient(P, axis=0))
    up = np.array([0.13, 0.21, 0.97]) if abs(T[:, 2]).mean() < 0.9 else np.array([0.97, 0.21, 0.13])
    X = unit(np.cross(np.broadcast_to(up, T.shape), T))
    Y = np.cross(T, X)
    a = np.linspace(0, math.tau, sides, endpoint=False)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    A = a[None] + twist * L[:, None]
    rr = rad[:, None] * (1 + (0.16 * np.abs(np.cos(a * flutes / 2)) if flutes else 0))
    v = P[:, None] + (np.cos(A)[..., None] * X[:, None] + np.sin(A)[..., None] * Y[:, None] * flat) * rr[..., None]
    if rough:
        v = v + ((fbm(v, 2.5 / max(rad.max(), 0.02) ** 0.5, 3, seed) * rough)[..., None]) * unit(v - P[:, None])
    v = np.concatenate([v.reshape(-1, 3), P[:1], P[-1:]])
    i = np.arange(sides)
    ends = np.concatenate([np.stack([(i + 1) % sides, i, np.full(sides, k * sides)], 1), np.stack([(k - 1) * sides + i, (k - 1) * sides + (i + 1) % sides, np.full(sides, k * sides + 1)], 1)])
    uv = np.concatenate([np.stack([np.tile(a / math.tau, k), np.repeat(L, sides)], 1), [[0, 0], [0, L[-1]]]])
    c = np.full((len(v), 3), tone) * (0.8 + 0.4 * np.clip(0.5 + fbm(v, 3.0, 3, seed), 0, 1))[:, None]
    return put(v, [stone.grid_faces(sides, k, True), ends], mat, name, col=c, uv=uv, mask=np.tile((gilded, 0.15, 0.0), (len(v), 1)), fix=True)


def lathe(profile, mat, at=(0, 0, 0), R=None, sides=96, smoothing=0, squash=1.0, shape=None, gild=None, seed=0, dent=0.0, name="lathe", tone=1.0):
    """Turn (radius, z) points about z. shape(a, z, r) → r bends the outline; gild(a, z) → 0..1; angle 0 is the front."""
    pr = np.array(profile, float)
    if smoothing:
        pr = curve(*[(x, 0, z) for x, z in pr], k=smoothing)[:, [0, 2]]
    a = np.linspace(0, math.tau, sides, endpoint=False)
    A, Z = np.meshgrid(a, pr[:, 1])
    r = np.meshgrid(a, pr[:, 0])[1]
    if shape:
        r = shape(np.where(A > PI, A - math.tau, A), Z, r)
    v = np.stack([r * np.sin(A), -r * np.cos(A) * squash, Z], -1)
    if dent:
        v = v + (dent * 2 * fbm(v + seed, 1.4 / max(pr[:, 0].max(), 0.05), 3, seed))[..., None] * unit(v * (1, 1, 0) + 1e-9)
    v = v.reshape(-1, 3)
    m = np.zeros((len(v), 3))
    if gild:
        m[:, 0] = np.clip(gild(np.where(A > PI, A - math.tau, A), Z), 0, 1).ravel()
    c = np.full((len(v), 3), tone) * (0.75 + 0.5 * np.clip(0.5 + 0.6 * fbm(v + seed, 2.0 / max(pr[:, 0].max(), 0.05), 4, seed), 0, 1))[:, None]
    k = len(pr)
    caps = [np.arange(sides)[::-1][None], ((k - 1) * sides + np.arange(sides))[None]]
    return put(v, [stone.grid_faces(sides, k, True), *caps], mat, name, at, R, col=c, mask=m, fix=True)


def block(size, seed, chip=0.05, cuts=14, pal=None):
    """A hewn block as a mesh (link it as often as needed): edges worn, corners knocked off."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    v = np.array([x.co[:] for x in bm.verts])
    f = np.array([[x.index for x in p.verts] for p in bm.faces])
    bm.free()
    s = np.array(size, float) / 2
    p = v * s
    e = chip * 1.6
    inner = np.clip(p, -(s - e), s - e)
    d = p - inner
    L = np.linalg.norm(d, axis=1, keepdims=True)
    p = np.where(L > 1e-6, inner + d / np.maximum(L, 1e-6) * np.minimum(L, e), p)
    n = unit(d + v * 1e-3)
    q = p + seed * 7.3
    p = p + n * (chip * 0.7 * fbm(q, 1.6, 4, seed) - chip * 2.2 * np.clip(ridged(q, 0.9, 3, seed + 3) - 0.68, 0, 1) * 2)[:, None]
    lo, hi = (np.array(srgb(c)) for c in (pal or (0x4A4744, 0x8C857B)))
    t = np.clip(0.45 + 0.7 * fbm(q, 1.1, 4, seed + 1), 0, 1)[:, None]
    return mesh("block", p, f, col=lo + (hi - lo) * t, sharp=50)


# ---------------------------------------------------------------- materials


def _mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    g = Graph(m.node_tree)
    b = next(n for n in g.n if n.bl_idname == "ShaderNodeBsdfPrincipled") if any(n.bl_idname == "ShaderNodeBsdfPrincipled" for n in g.n) else g.node("ShaderNodeBsdfPrincipled")
    out = next((n for n in g.n if n.bl_idname == "ShaderNodeOutputMaterial"), None) or g.node("ShaderNodeOutputMaterial")
    g.l.new(b.outputs[0], out.inputs[0])
    return m, g, b, out


def _bump(g, b, h, strength=0.4, dist=0.02):
    n = g.node("ShaderNodeBump")
    g.put(n.inputs["Strength"], strength)
    g.put(n.inputs["Distance"], dist)
    g.put(n.inputs["Height"], h)
    g.l.new(n.outputs[0], b.inputs["Normal"])


def _where(g):
    return Sock(g, g.node("ShaderNodeTexCoord").outputs["Object"])


def _ao(g, dist):
    n = g.node("ShaderNodeAmbientOcclusion", samples=4, only_local=False)
    n.inputs["Distance"].default_value = dist
    return Sock(g, n.outputs["AO"])


def steel(name="steel", base=0x5A5C62, gold=0xA8793A, rough=(0.26, 0.55), grime=0x14100D, scale=1.0, rust=0.25, bright=0xC9CCD2, dirt=0.35):
    """Metal that has seen a war: Col is its tone, Mask r gilding, g worn edges. scale: size of the figure over a man's."""
    m, g, b, _ = _mat(name)
    p = _where(g)
    k = 1.0 / scale
    tone = g.rgb(g.attr("Col"))[0]
    gild, wear, _h = g.rgb(g.attr("Mask"))
    n1 = g.noise(p, 3.0 * k, 6, 0.4, rough=0.62)
    n2 = g.noise(p, 19.0 * k, 5, rough=0.6)
    x, y, z = g.xyz(p)
    scr = g.noise(g.join(x * 60 * k + n1 * 8, y * 60 * k, z * 3 * k), 1.0, 2).step(0.6, 0.74)
    scr2 = g.noise(g.join(x * 4 * k, z * 5 * k + n1 * 3, y * 90 * k), 1.0, 2).step(0.62, 0.76)
    edge = (g.geo("Pointiness").step(0.52, 0.6) * 0.8 + wear * n2.step(0.3, 0.6)).sat()
    gild = gild.step(0.35, 0.65) * (1.0 - (n1 * 0.6 + n2 * 0.4).step(0.56, 0.68) * 0.75)
    col = g.mix(srgb(base), srgb(bright), (edge * 0.75 + scr * 0.22 + scr2 * 0.18).sat())
    col = g.mix(col, g.mix(srgb(gold), srgb(0xF0CB86), edge * 0.7), gild)
    ao = _ao(g, dirt * scale)
    foul = ((1.0 - ao.step(0.25, 0.85)) * 0.8 + n1.step(0.52, 0.72) * 0.35).sat()
    col = g.scale(col, tone)
    red = (n2 * n1).step(0.24, 0.36) * rust
    col = g.mix(col, srgb(0x4E2412), red)
    col = g.mix(col, srgb(grime), foul * 0.8)
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Metallic"], (1.0 - foul * 0.6 - red * 0.8).sat())
    g.put(b.inputs["Roughness"], (g.lerp(rough[0], rough[1], n1.step(0.3, 0.7)) + foul * 0.35 + red * 0.4 - edge * 0.08).sat())
    ham = g.voronoi(p, 9.0 * k, "SMOOTH_F1")
    pit = g.noise(p, 55.0 * k, 3).step(0.6, 0.72)
    _bump(g, b, n2 * 0.3 + n1 * 0.4 + ham * 0.35 - scr * 0.12 - scr2 * 0.1 - pit * 0.15, 0.4, 0.02 * scale)
    return m


def mail(name="mail", scale=1.0, base=0x3A3B40):
    m, g, b, _ = _mat(name)
    p = _where(g)
    r = g.voronoi(p, 26.0 / scale, rand=0.25)
    g.put(b.inputs["Base Color"], g.mix(srgb(base), srgb(0x070708), r.step(0.35, 0.6)))
    g.put(b.inputs["Metallic"], 0.9)
    g.put(b.inputs["Roughness"], 0.45)
    _bump(g, b, 1.0 - (r - 0.32).abs() * 3, 0.9, 0.03 * scale)
    return m


def cloth(name, image=None, color=0x5A1C1C, scale=1.0, through=0.3, dirt=0x2A221B, rough=0.9, sheen=0.25, weave=1.0):
    """Woven cloth: painted by an image (uv, its alpha tears it) or one colour × Col. Mask b: soaked and dark. Light passes through."""
    m, g, b, out = _mat(name)
    p, uv = _where(g), g.uv()
    ti = None
    if image is not None:
        ti = g.node("ShaderNodeTexImage", image=image, extension="EXTEND", interpolation="Cubic")
        g.put(ti.inputs[0], uv)
        col = Sock(g, ti.outputs[0])
    else:
        col = g.mul(srgb(color), g.attr("Col"))
    n1 = g.noise(p, 1.6 / scale, 6, 0.6, rough=0.65)
    wet = g.rgb(g.attr("Mask"))[2]
    col = g.mix(col, srgb(dirt), (n1.step(0.5, 0.75) * 0.45 + wet * 0.7).sat())
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Roughness"], g.lerp(rough, 0.45, wet))
    g.put(b.inputs["Sheen Weight"], sheen)
    x, y, _z = g.xyz(uv)
    w = (x * 900).sin() * (y * 900).sin()
    _bump(g, b, w * 0.12 * weave + g.noise(p, 9 / scale, 4) * 0.8, 0.3, 0.02 * scale)
    tr = g.node("ShaderNodeBsdfTranslucent")
    g.put(tr.inputs[0], g.scale(col, 1.3))
    mx = g.node("ShaderNodeMixShader")
    mx.inputs[0].default_value = through
    g.l.new(b.outputs[0], mx.inputs[1])
    g.l.new(tr.outputs[0], mx.inputs[2])
    last = mx
    if ti:
        hole = g.node("ShaderNodeMixShader")
        g.l.new(ti.outputs[1], hole.inputs[0])
        g.l.new(g.node("ShaderNodeBsdfTransparent").outputs[0], hole.inputs[1])
        g.l.new(mx.outputs[0], hole.inputs[2])
        last = hole
    g.l.new(last.outputs[0], out.inputs[0])
    return m


def stone_mat(name="stone", scale=1.0, wet=0.0, moss=0x3C4424, moss_amount=0.4, tint=(1, 1, 1)):
    """Stone painted by Col; moss on what looks up; Mask b (or wet) makes it shine."""
    m, g, b, _ = _mat(name)
    p = Sock(g, g._one("ShaderNodeNewGeometry").outputs["Position"])
    n1 = g.noise(p, 0.9 / scale, 7, 0.3, rough=0.62)
    n2 = g.noise(p, 14.0 / scale, 6, rough=0.65)
    cr = g.voronoi(p, 1.7 / scale, "DISTANCE_TO_EDGE")
    col = g.scale(g.mul(g.attr("Col"), tuple(tint)), n1.step(0.2, 0.8) * 1.1 + n2 * 0.7 + 0.05)
    up = g.xyz(g.geo("Normal"))[2]
    col = g.mix(col, g.mix(srgb(moss), srgb(0x6A6A3A), n2.step(0.4, 0.7)), (up.step(0.3, 0.8) * n1.step(0.48, 0.6) * moss_amount).sat())
    w = (g.rgb(g.attr("Mask"))[2] + wet * n1.step(0.35, 0.55)).sat()
    ao = _ao(g, 0.5 * scale)
    col = g.scale(col, (0.35 + 0.65 * ao) * (1.0 - w * 0.5))
    g.put(b.inputs["Base Color"], col)
    g.put(b.inputs["Roughness"], g.lerp(0.88, 0.12, w))
    _bump(g, b, (n2 * 0.6 + n1 * 1.5 + cr.step(0.0, 0.03) * 0.25) * (1.0 - w * 0.85), 0.9, 0.09 * scale)
    return m


def leather(name="leather", base=0x3A261A, scale=1.0, rough=0.55):
    m, g, b, _ = _mat(name)
    p = _where(g)
    n = g.noise(p, 5 / scale, 6, rough=0.6)
    v = g.voronoi(p, 40 / scale)
    g.put(b.inputs["Base Color"], g.scale(g.mul(srgb(base), g.attr("Col")), n * 1.2 + 0.4))
    g.put(b.inputs["Roughness"], n * 0.4 + rough - 0.2)
    _bump(g, b, v * 0.3 + n, 0.4, 0.015 * scale)
    return m


def wood(name="wood", base=0x4A3524, scale=1.0):
    m, g, b, _ = _mat(name)
    x, y, z = g.xyz(g.uv())
    n = g.noise(g.join(x * 14, y * 0.7 / scale, 0.0), 1.0, 5, 0.4)
    g.put(b.inputs["Base Color"], g.scale(g.mul(srgb(base), g.attr("Col")), n * 1.7 + 0.2))
    g.put(b.inputs["Roughness"], 0.75)
    _bump(g, b, n, 0.6, 0.02 * scale)
    return m


def plain(name, color, rough=0.6, metal=0.0, **sockets):
    """One Principled surface, colour × Col; further sockets by name with _ for spaces (Subsurface_Weight=0.3)."""
    m, g, b, _ = _mat(name)
    g.put(b.inputs["Base Color"], g.mul(srgb(color), g.attr("Col")))
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for k, v in sockets.items():
        b.inputs[k.replace("_", " ")].default_value = v
    return m


def glow(name, color, power=8.0):
    m, g, b, out = _mat(name)
    e = g.node("ShaderNodeEmission")
    e.inputs[0].default_value = (*srgb(color), 1)
    e.inputs[1].default_value = power
    g.l.new(e.outputs[0], out.inputs[0])
    return m


# ---------------------------------------------------------------- painted cloth


def disc(x, y, r, soft=0.006):
    return 1 - smooth(np.hypot(x, y), r - soft, r + soft)


def bar(x, y, w, h, soft=0.006):
    return (1 - smooth(np.abs(x), w - soft, w + soft)) * (1 - smooth(np.abs(y), h - soft, h + soft))


def picture(name, rgba):
    """(H, W, 4) linear, first row on top → an image."""
    h, w = rgba.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    im.colorspace_settings.is_data = True
    im.alpha_mode = "CHANNEL_PACKED"
    im.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
    im.update()
    return im


def banner(name, field, ink, emblem, aspect=2.5, res=512, seed=0, fade=0.4, torn=0.18, holes=0.5, second=None, border=True, sides=0.03):
    """A torn banner. emblem(x, y) → 0..1 with x in ±0.5 and y down from the top in widths. second: colour of its other half."""
    w, h = res, int(res * aspect)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = x / w - 0.5, y / w
    p = np.stack([x, y, x * 0 + seed * 5.7], -1)
    col = np.broadcast_to(np.array(srgb(field), np.float32), (h, w, 3)).copy()
    if second is not None:
        col = np.where((x > 0)[..., None], np.array(srgb(second), np.float32), col)
    m = np.clip(emblem(x, y), 0, 1)
    if border:
        e = 0.5 - np.abs(x)
        m = np.maximum(m, smooth(e, 0.045, 0.052) * (1 - smooth(e, 0.075, 0.082)))
    worn = smooth(fbm(p, 7.0, 5, seed + 2), 0.1, 0.42)
    m = m * (1 - 0.65 * worn)
    col = col + (np.array(srgb(ink), np.float32) - col) * m[..., None]
    grey = col.mean(-1, keepdims=True)
    age = np.clip(0.5 + fbm(p, 2.2, 5, seed + 3), 0, 1)[..., None]
    col = col + (grey * 1.1 + 0.02 - col) * fade * age
    col = col * (0.6 + 0.6 * np.clip(0.5 + fbm(p, 4.0, 5, seed + 4), 0, 1))[..., None]
    # Blood and mud climb from the hem.
    t = y / aspect
    mud = smooth(t + 0.25 * fbm(p, 3.0, 4, seed + 5), 0.62, 1.05)[..., None] * 0.75
    col = col + (np.array(srgb(0x231811)) - col) * mud
    hem = 1 - torn * np.clip(0.5 + 0.9 * fbm(np.stack([x * 1.0, x * 0, x * 0 + seed], -1), 5.0, 4, seed + 6) + 0.35 * noise(np.stack([x, y * 0.05, x * 0], -1), 60.0, seed), 0, 1.4)
    a = 1 - smooth(t, hem - 0.004, hem)
    a = a * smooth(0.5 - np.abs(x), sides * np.clip(fbm(np.stack([x * 0 + np.sign(x), y, x * 0 + seed], -1), 6.0, 4, seed + 7) + 0.1, 0, 1) * 3 - 0.002, sides * np.clip(fbm(np.stack([x * 0 + np.sign(x), y, x * 0 + seed], -1), 6.0, 4, seed + 7) + 0.1, 0, 1) * 3 + 0.003)
    rip = fbm(p * (1.0, 0.45, 1.0), 4.0, 5, seed + 8) + 0.25 * t
    a = a * (1 - holes * (smooth(rip, 0.46, 0.475))) if holes else a
    return picture(name, np.concatenate([col, np.clip(a, 0, 1)[..., None]], -1))


# ---------------------------------------------------------------- cloth that hangs


def sheet(top, down, nu=40, nv=90, folds=0.0, waves=5, seed=0):
    """A cloth grid. top: points of its upper edge (nu are taken along them); down(u, s) → offset, s 0..1 from top to hem.

    Returns (v, f, uv, pin) with pin = 1 along the top.
    """
    e = curve(*top, k=nu)
    U, S = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    v = np.stack([np.interp(U, np.linspace(0, 1, nu), e[:, i]) for i in range(3)], -1) + down(U, S)
    if folds:
        v[..., 1] += folds * np.sin(U * math.tau * waves + seed + 1.5 * S) * smooth(S, 0, 0.15)
    f = stone.grid_faces(nu, nv, False)
    uv = np.stack([U, 1 - S], -1).reshape(-1, 2)
    return v.reshape(-1, 3), f, uv, (S.ravel() < 0.5 / nv).astype(float)


def drape(parts, colliders=(), frames=60, wind=(0, 0, 0), gust=0.0, stiff=8.0, gravity=1.0, mass=0.4, quality=6, gap=0.03, damp=2.0, tag="cloth"):
    """Let sheets [(v, f, uv, pin), …] fall together. Returns their settled vertices. Cached by what goes in."""
    key = hashlib.sha1()
    for v, f, _uv, pin in parts:
        key.update(np.round(v, 4).tobytes() + pin.tobytes())
    for o in colliders:
        a = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get("co", a)
        key.update(np.round(a, 2).tobytes() + repr([round(x, 3) for r in o.matrix_world for x in r]).encode())
    key.update(repr((frames, wind, gust, stiff, gravity, mass, quality, gap, damp)).encode())
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, f"{tag}-{key.hexdigest()[:16]}.npy")
    cuts = np.cumsum([len(p[0]) for p in parts])[:-1]
    if os.path.exists(path):
        return np.split(np.load(path), cuts)
    say("drape", tag, sum(len(p[0]) for p in parts), "points")
    s = bpy.context.scene
    base = np.concatenate([[0], cuts])
    v = np.concatenate([p[0] for p in parts])
    f = np.concatenate([p[1] + b for p, b in zip(parts, base)])
    me = mesh("drape", v, f)
    ob = link(me)
    vg = ob.vertex_groups.new(name="pin")
    pin = np.concatenate([p[3] for p in parts])
    for w in np.unique(pin[pin > 0]):
        vg.add(np.nonzero(pin == w)[0].tolist(), float(w), "REPLACE")
    made = []
    for o in colliders:
        o.modifiers.new("hit", "COLLISION")
        o.collision.thickness_outer = gap
        o.collision.cloth_friction = 12
    if any(wind):
        d = Vector(wind)
        bpy.ops.object.effector_add(type="WIND", location=(0, 0, 0), rotation=d.to_track_quat("Z", "Y").to_euler())
        bpy.context.object.field.strength = d.length
        made.append(bpy.context.object)
    if gust:
        bpy.ops.object.effector_add(type="TURBULENCE", location=(0, 0, 0))
        bpy.context.object.field.strength = gust
        bpy.context.object.field.size = 2.5
        made.append(bpy.context.object)
    md = ob.modifiers.new("cloth", "CLOTH")
    c = md.settings
    c.quality, c.mass, c.air_damping = quality, mass, damp * 0.5
    c.tension_stiffness = c.compression_stiffness = stiff * 3
    c.shear_stiffness, c.bending_stiffness = stiff, 0.25 * stiff
    c.vertex_group_mass = "pin"
    c.pin_stiffness = 20
    c.effector_weights.gravity = gravity
    md.collision_settings.use_collision = bool(colliders)
    md.collision_settings.distance_min = gap
    md.collision_settings.collision_quality = 3
    md.point_cache.frame_start, md.point_cache.frame_end = 1, frames
    s.frame_start, s.frame_end = 1, frames
    for k in range(1, frames + 1):
        s.frame_set(k)
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = np.empty(len(v) * 3, np.float32)
    ev.data.vertices.foreach_get("co", out)
    out = out.reshape(-1, 3)
    for o in (ob, *made):
        bpy.data.objects.remove(o)
    for o in colliders:
        o.modifiers.clear()
    s.frame_set(1)
    np.save(path, out)
    say("draped")
    return np.split(out, cuts)


def hang(part, v, mat, name="cloth", col=None, mask=None, thick=0.0):
    """A settled sheet as an object, smoothed once finer."""
    ob = put(v, part[1], mat, name, uv=part[2], col=col, mask=mask, sharp=None)
    m = ob.modifiers.new("fine", "SUBSURF")
    m.levels = m.render_levels = 1
    if thick:
        t = ob.modifiers.new("thick", "SOLIDIFY")
        t.thickness = thick
    return ob


# ---------------------------------------------------------------- our own people


def hero(name="seraphine", at=(0, 0, 0), turn=0.0, aims=None, height=None):
    """One of .shots/concepts/bodies, for scale. turn 0 looks to +y (away from the camera).

    aims: {bone: direction}, in the figure's own axes when it looks to +y (its right is +x), parents first.
    Bones: J_Bip_{L,R}_{UpperArm,LowerArm,Hand,UpperLeg,LowerLeg,Foot}, J_Bip_C_{Hips,Spine,Chest,Neck,Head}.
    Returns (root, function bone name → world position of its head).
    """
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SHOTS, "bodies", name + ".glb"))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    for o in new:
        if o.name.startswith("Icosphere"):
            o.hide_render = True
    rest = dict(J_Bip_L_UpperArm=(-0.22, 0.02, -1), J_Bip_R_UpperArm=(0.22, 0.02, -1), J_Bip_L_LowerArm=(-0.12, 0.2, -1), J_Bip_R_LowerArm=(0.12, 0.2, -1), J_Bip_L_Hand=(-0.05, 0.15, -1), J_Bip_R_Hand=(0.05, 0.15, -1))
    rest.update(aims or {})
    W = arm.matrix_world.to_3x3().normalized()
    order = {b.name: i for i, b in enumerate(arm.data.bones)}
    for bone, to in sorted(rest.items(), key=lambda kv: order.get(kv[0], 999)):
        pb = arm.pose.bones.get(bone)
        if pb is None:
            say("no bone", bone)
            continue
        bpy.context.view_layer.update()
        kid = next((c for c in pb.children if "Bip" in c.name), None)
        now = ((kid.head if kid else pb.tail) - pb.head).normalized()
        want = (W.inverted() @ Vector(to)).normalized()
        q = now.rotation_difference(want)
        M = pb.matrix.copy()
        pb.matrix = Matrix.Translation(M.translation) @ q.to_matrix().to_4x4() @ M.to_3x3().to_4x4()
    for o in new:
        for ms in o.material_slots if o.type == "MESH" else ():
            _tame(ms.material)
    top = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(height / 1.65 if height else 1.0, 4)
    for o in new:
        if o.parent is None:
            o.matrix_world = top @ o.matrix_world
    bpy.context.view_layer.update()
    return arm, lambda b: arm.matrix_world @ arm.pose.bones[b].head


def _tame(m):
    """An imported material as plain, lit cloth and skin."""
    if m is None or m.get("tame"):
        return
    m["tame"] = True
    t = m.node_tree
    img = next((n for n in t.nodes if n.bl_idname == "ShaderNodeTexImage"), None)
    b = next((n for n in t.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None) or t.nodes.new("ShaderNodeBsdfPrincipled")
    out = next(n for n in t.nodes if n.bl_idname == "ShaderNodeOutputMaterial")
    if img:
        t.links.new(img.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.65
    b.inputs["Metallic"].default_value = 0
    for l in list(b.inputs["Emission Color"].links):
        t.links.remove(l)
    b.inputs["Emission Strength"].default_value = 0
    last = b
    if img and any(k in m.name.lower() for k in ("hair", "lash", "brow", "eye", "mouth", "face")):
        mx, tr = t.nodes.new("ShaderNodeMixShader"), t.nodes.new("ShaderNodeBsdfTransparent")
        t.links.new(img.outputs[1], mx.inputs[0])
        t.links.new(tr.outputs[0], mx.inputs[1])
        t.links.new(b.outputs[0], mx.inputs[2])
        last = mx
    t.links.new(last.outputs[0], out.inputs[0])


# ---------------------------------------------------------------- light, air, picture


class Sky:
    """A sky as a function of direction. It lights the scene and fills the picture behind it.

    sun: direction to the sun or moon. zenith, high, low: colours from the top down to the horizon; around: the colour
    round the sun; clouds: cover 0..1; lit, shade: cloud colours; orb: size of the visible disc in radians (0 none).
    """

    def __init__(self, sun, zenith, high, low, around, lit, shade, clouds=0.5, scale=1.0, seed=3, power=1.0, disc=0.0, disc_color=0xFFF2D8, stars=0.0, streak=1.8, spread=6.0):
        self.sun = unit(sun)
        self.c = {k: np.array(srgb(v)) for k, v in dict(zenith=zenith, high=high, low=low, around=around, lit=lit, shade=shade, disc=disc_color).items()}
        self.clouds, self.scale, self.seed, self.power, self.disc, self.stars, self.streak, self.spread = clouds, scale, seed, power, disc, stars, streak, spread

    def air(self, d):
        """The clear sky, which is also the colour of far fog."""
        c = self.c
        z = np.clip(d[..., 2], -0.05, 1)
        t1, t2 = smooth(z, 0.0, 0.28)[..., None], smooth(z, 0.18, 0.8)[..., None]
        col = c["low"] * (1 - t1) + c["high"] * t1
        col = col * (1 - t2) + c["zenith"] * t2
        k = np.clip(d @ self.sun, 0, 1)
        return col + c["around"] * (0.55 * k ** self.spread + 0.9 * k ** (self.spread * 6) + 1.5 * k ** 220)[..., None]

    def __call__(self, d):
        col = self.air(d)
        z = np.maximum(d[..., 2], 0.012)
        k = np.clip(d @ self.sun, 0, 1)
        if self.stars:
            h = kit._hash(*(np.floor(d[..., i] * 420).astype(np.int64) for i in range(3)), 5)
            col = col + (self.stars * np.clip((h - 0.9975) / 0.0025, 0, 1) * smooth(d[..., 2], 0.02, 0.4))[..., None]
        if self.disc:
            ang = np.arccos(np.clip(d @ self.sun, -1, 1))
            m = 1 - smooth(ang, self.disc * 0.96, self.disc)
            col = col + (self.c["disc"] * m[..., None]) * 6
        if self.clouds:
            zz = z + 0.09
            p = np.stack([d[..., 0] / zz * self.scale, d[..., 1] / zz * self.scale * 0.6, z * self.streak], -1)
            warp = fbm(p, 0.7, 3, self.seed + 1)[..., None] * 0.9
            n = fbm(p + warp, 0.75, 7, self.seed, 0.55)
            up = fbm(p + warp + unit(self.sun * (1, 1, 0.3)) * 0.22, 0.75, 5, self.seed, 0.55)
            lo = 0.34 - 0.7 * self.clouds
            m = smooth(n, lo, lo + 0.3) * smooth(d[..., 2], -0.01, 0.05)
            bright = np.clip(0.45 + (n - up) * 2.6 + 0.8 * k ** 5 - (n - lo) * 0.5, 0, 1)[..., None]
            silver = (np.exp(-(((n - lo - 0.05) / 0.09) ** 2)) * k ** 8)[..., None]
            cl = self.c["shade"] * (1 - bright) + self.c["lit"] * bright + self.c["around"] * silver * 2.2
            col = col * (1 - m[..., None]) + cl * m[..., None]
        return col * self.power

    def light(self, strength=1.0, sun=4.0, sun_color=0xFFC890, size=0.03):
        """World light from this sky and a lamp where the sun stands."""
        h, w = 256, 512
        y, x = np.mgrid[0:h, 0:w]
        # Blender's equirect: u = 0.5 - atan2(y, x) / tau.
        a, e = (0.5 - (x + 0.5) / w) * math.tau, PI / 2 - (y + 0.5) / h * PI
        d = np.stack([np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)], -1)
        px = np.minimum(self(d), 8)
        img = picture("sky", np.concatenate([px, np.ones((h, w, 1))], -1))
        s = bpy.context.scene
        s.world = bpy.data.worlds.new("sky")
        s.world.use_nodes = True
        g = Graph(s.world.node_tree)
        bg = next((n for n in g.n if n.bl_idname == "ShaderNodeBackground"), None) or g.node("ShaderNodeBackground")
        out = next((n for n in g.n if n.bl_idname == "ShaderNodeOutputWorld"), None) or g.node("ShaderNodeOutputWorld")
        t = g.node("ShaderNodeTexEnvironment", image=img)
        g.l.new(t.outputs[0], bg.inputs[0])
        g.l.new(bg.outputs[0], out.inputs[0])
        bg.inputs[1].default_value = strength
        if sun:
            lamp("SUN", tuple(self.sun * 50), (0, 0, 0), sun, sun_color, size)


def lamp(kind, at, to, power, color=0xFFFFFF, size=1.0):
    """SUN, AREA, POINT or SPOT."""
    l = bpy.data.lights.new("lamp", kind)
    l.energy = power
    l.color = srgb(color)
    if kind == "SUN":
        l.angle = size
    elif kind == "AREA":
        l.size = size
    else:
        l.shadow_soft_size = size
    ob = bpy.data.objects.new("lamp", l)
    ob.location = at
    ob.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    ob.visible_camera = False
    bpy.context.scene.collection.objects.link(ob)
    return ob


def shoot(name, sky, size=(1920, 1080), samples=96, fog=0.012, fog_height=14.0, fog_base=0.0, haze=0.0015, patch=0.6, fog_color=None, fog_gain=1.0, grade=None, far=700.0, seed=0, keep=True):
    """Render from the scene's camera, lay sky and fog behind and between, grade, save .shots/concepts/<name>.jpg.

    fog: density at the height fog_base, thinning by e every fog_height metres; haze: the same at every height;
    patch: how much it drifts in banks; fog_color(d) → colour by direction (default: the clear sky's);
    grade: arguments for post.finish. --scale 0.5 --samples 24 on the command line make a quick try;
    --regrade reuses the last render, so only sky, fog and grade are done again.
    """
    k = arg("scale", 1.0, float)
    w, h = int(size[0] * k), int(size[1] * k)
    s = bpy.context.scene
    exr = os.path.join(SHOTS, "cache", name + ".exr")
    os.makedirs(CACHE, exist_ok=True)
    if not (arg("regrade") and os.path.exists(exr)):
        s.render.engine = "CYCLES"
        c = s.cycles
        c.device = "CPU"
        c.samples = arg("samples", samples, int)
        c.use_adaptive_sampling, c.adaptive_threshold = True, 0.02
        c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 6, 3, 3, 24
        c.sample_clamp_indirect = 4
        s.render.film_transparent = True
        s.render.resolution_x, s.render.resolution_y = w, h
        s.view_layers[0].use_pass_mist = True
        s.world.mist_settings.start, s.world.mist_settings.depth, s.world.mist_settings.falloff = 0, far, "LINEAR"
        s.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
        s.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
        s.render.image_settings.color_depth = "32"
        s.render.filepath = exr
        say("render", w, h, c.samples)
        bpy.ops.render.render(write_still=True)
        # The depth once more with everything opaque: torn cloth speckles the pass of the picture itself.
        flat = bpy.data.materials.new("flat")
        s.view_layers[0].material_override = flat
        c.use_denoising, c.samples, c.max_bounces, c.use_adaptive_sampling = False, 96 if s.camera.data.dof.use_dof else 16, 0, False
        s.render.filepath = exr[:-4] + "-depth.exr"
        bpy.ops.render.render(write_still=True)
        s.view_layers[0].material_override = None
        say("rendered")
    px, a, _ = _read(exr)
    _, full_, mist = _read(exr[:-4] + "-depth.exr")
    h, w = a.shape
    cam = s.camera
    M = np.array(cam.matrix_world)
    tan = 18.0 / cam.data.lens
    y, x = np.mgrid[0:h, 0:w]
    ray = np.stack([((x + 0.5) / w * 2 - 1) * tan, (1 - (y + 0.5) / h * 2) * tan * h / w, -np.ones((h, w))], -1) @ M[:3, :3].T
    ln = np.linalg.norm(ray, axis=-1)
    d = ray / ln[..., None]
    t = np.where(full_ > 0.001, np.clip(mist, 0, 1), 1) * far * ln
    o = M[:3, 3]
    back = sky(d)
    px = px + back * (1 - a[..., None])
    # Fog: thick below, drifting in banks, coloured by where one looks.
    n = 14
    q = max(1, w // 480)
    ds, ts = d[::q, ::q], t[::q, ::q]
    bank = np.zeros(ts.shape)
    full = np.zeros(ts.shape)
    for i in range(n):
        u = ((i + 0.5) / n) ** 1.7
        p = o + ds * (np.minimum(ts, 260) * u)[..., None]
        wgt = np.exp(-np.clip(p[..., 2] - fog_base, -3 * fog_height, None) / fog_height) * ((i + 1) / n) ** 0.7
        bank += wgt * (1 + patch * 2.2 * fbm(p * (1, 1, 2.2), 0.07, 4, seed + 11))
        full += wgt
    bank = np.clip(bank / full, 0.05, 3)
    from PIL import Image

    bank = np.asarray(Image.fromarray(bank.astype(np.float32), "F").resize((w, h), Image.BICUBIC))
    dz = np.where(np.abs(d[..., 2]) < 1e-4, 1e-4, d[..., 2])
    zend = np.clip((o[2] - fog_base) / fog_height, -3, 50)
    x_ = np.clip(t * dz / fog_height, -(3 + zend), 60)
    tau = fog * fog_height * math.exp(-zend) * (1 - np.exp(-x_)) / dz * bank + haze * t
    T = np.exp(-np.clip(tau, 0, 30))[..., None]
    air = (fog_color(d) if fog_color else sky.air(d) * sky.power) * fog_gain
    px = px * T + air * (1 - T)
    v = M[:3, :3].T @ sky.sun
    sun = (0.5 + 0.5 * v[0] / -v[2] / tan, 0.5 - 0.5 * v[1] / -v[2] / (tan * h / w), True) if v[2] < -0.05 else (0.5, 0.2, False)
    path = os.path.join(SHOTS, name)
    post.finish(px.astype(np.float32), path, sun=sun, **(grade or {}))
    say("saved", path + ".jpg")


def _read(path):
    import OpenImageIO as oiio

    got = {}
    inp = oiio.ImageInput.open(path)
    i = 0
    while inp.seek_subimage(i, 0):
        sp = inp.spec()
        data = np.asarray(inp.read_image(i, 0, 0, sp.nchannels, oiio.FLOAT)).reshape(sp.height, sp.width, -1)
        part = sp.getattribute("name") or ""
        for j, ch in enumerate(sp.channelnames):
            got[ch if "." in ch else f"{part}.{ch}"] = data[..., j]
        i += 1
    inp.close()
    pick = lambda what, ch: next(v for k, v in got.items() if what in k and k.rsplit(".", 1)[-1] in ch)
    rgb = np.stack([pick("Combined", c) for c in "RGB"], -1)
    return rgb, np.clip(pick("Combined", "A"), 0, 1), pick("Mist", ("Z", "V", "X", "Y"))


camera = kit.camera
