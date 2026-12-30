"""The things on the icon sheet as pictures: the nine weapon models, and worn things, food and finds modelled here.

  /usr/bin/node --import tsx scripts/assets/icons/things.ts [names…]

which decodes public/assets/models/weapons/*.glb and calls

  blender -b --factory-startup -P assets-src/blender/icons/render.py -- [names…] --glb DIR --out DIR

`<name>.png` is a thing posed for its own icon; `art-<name>.png` is a weapon upright, head up, for the
arts that show one (`scripts/assets/icons/*.glsl.ts` lay it on their pictures).
"""
import argparse
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

TAU = math.tau
SIZE = 640


def srgb(value):
    out = []
    for s in (16, 8, 0):
        c = ((value >> s) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


def material(name, color, metal=0.0, rough=0.5, glow=0.0, coat=0.0, sheen=0.0, glass=0.0, sub=0.0, bump=0.0, bump_scale=40.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    b = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgba = srgb(color) if isinstance(color, int) else color
    put = {"Base Color": rgba, "Metallic": metal, "Roughness": rough, "Coat Weight": coat, "Coat Roughness": 0.08, "Sheen Weight": sheen,
           "Transmission Weight": glass, "Subsurface Weight": sub, "Emission Color": rgba, "Emission Strength": glow, "IOR": 1.45}
    for key, value in put.items():
        b.inputs[key].default_value = value
    if bump:
        noise, bumped = tree.nodes.new("ShaderNodeTexNoise"), tree.nodes.new("ShaderNodeBump")
        noise.inputs["Scale"].default_value = bump_scale
        noise.inputs["Detail"].default_value = 5
        bumped.inputs["Strength"].default_value = bump
        bumped.inputs["Distance"].default_value = 0.02
        tree.links.new(noise.outputs[0], bumped.inputs["Height"])
        tree.links.new(bumped.outputs[0], b.inputs["Normal"])
    return m


def metals():
    """The weapons' seven materials, polished for a portrait."""
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        key = m.name.split(".")[0]
        if b is None or key not in ("steel", "gold", "dark", "ivory", "grip", "accent", "glow"):
            continue
        b.inputs["Metallic"].default_value = {"steel": 1, "gold": 1, "dark": 0.9}.get(key, 0)
        b.inputs["Roughness"].default_value = {"steel": 0.2, "gold": 0.24, "dark": 0.3, "ivory": 0.32, "grip": 0.6, "accent": 0.5}.get(key, 0.3)
        b.inputs["Coat Weight"].default_value = {"ivory": 0.6, "dark": 0.5}.get(key, 0)
        if key == "dark":
            b.inputs["Base Color"].default_value = (0.05, 0.06, 0.085, 1)
        if key == "glow":
            b.inputs["Emission Strength"].default_value = 3.2


def light(kind_at, look, size, power, color):
    data = bpy.data.lights.new("l", "AREA")
    data.shape, data.size, data.size_y = "RECTANGLE", *size
    data.energy, data.color = power, color
    o = bpy.data.objects.new("l", data)
    o.location = kind_at
    o.rotation_euler = (Vector(look) - Vector(kind_at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)


def stage(tint):
    """A dark studio: one hard window above left, a cool strip right, the element's own light from behind and below."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    scene.world = world
    tree = world.node_tree
    tree.nodes.clear()
    out, back = tree.nodes.new("ShaderNodeOutputWorld"), tree.nodes.new("ShaderNodeBackground")
    ramp, sep, geo = tree.nodes.new("ShaderNodeValToRGB"), tree.nodes.new("ShaderNodeSeparateXYZ"), tree.nodes.new("ShaderNodeTexCoord")
    half = tree.nodes.new("ShaderNodeMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = half.inputs[2].default_value = 0.5
    links = tree.links
    links.new(geo.outputs["Generated"], sep.inputs[0])
    links.new(sep.outputs[2], half.inputs[0])
    links.new(half.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], back.inputs[0])
    links.new(back.outputs[0], out.inputs[0])
    e = ramp.color_ramp.elements
    while len(e) < 6:
        e.new(0.5)
    t = Vector(tint)
    # Ground bounce in the element's colour, a black horizon, then sky: what makes metal read as metal.
    for el, (pos, col) in zip(e, [(0.0, t * 0.2), (0.36, t * 0.14 + Vector((0.01, 0.01, 0.015))), (0.44, Vector((0.05, 0.06, 0.085))), (0.5, Vector((0.36, 0.41, 0.5))), (0.72, Vector((0.62, 0.7, 0.82))), (1.0, Vector((1.0, 0.98, 0.94)))]):
        el.position, el.color = pos, (*col, 1)
    light((-2.4, -2.6, 2.8), (0, 0, 0), (0.9, 2.6), 190, (1, 0.96, 0.88))
    light((2.8, -1.4, 0.4), (0, 0, 0), (0.35, 3.0), 60, (0.72, 0.86, 1))
    light((1.2, 2.6, -1.6), (0, 0, 0), (2.4, 0.8), 210, tuple(min(1, c * 0.85 + 0.15) for c in tint))
    light((-1.4, 2.6, 2.2), (0, 0, 0), (2.4, 0.5), 170, (1, 0.97, 0.92))


def shoot(path, centre, span):
    scene = bpy.context.scene
    cam = scene.camera
    if cam is None:
        data = bpy.data.cameras.new("cam")
        data.type = "ORTHO"
        cam = bpy.data.objects.new("cam", data)
        cam.rotation_euler = (math.pi / 2, 0, 0)
        scene.collection.objects.link(cam)
        scene.camera = cam
    cam.data.ortho_scale = span
    cam.location = Vector(centre) + Vector((0, -8, 0))
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


# -- weapons -------------------------------------------------------------

# Yaw about its own length, lean from upright, how many metres of it are seen from the tip down, how much broader
# than life it is shown (a blade is a hair's width in a small slot), light.
WEAPONS = {
    "katana": dict(yaw=24, lean=38, span=0.8, wide=1.5, tint=(0.18, 0.95, 0.82)),
    "longsword": dict(yaw=24, lean=43, span=0.8, wide=1.3, tint=(1.0, 0.78, 0.32)),
    "twinblades": dict(yaw=24, lean=42, span=0.86, wide=1.35, tint=(0.35, 1.0, 0.62)),
    "greataxe": dict(yaw=24, lean=43, span=0.86, tint=(1.0, 0.33, 0.1)),
    "spear": dict(yaw=22, lean=43, span=0.68, wide=1.15, tint=(0.25, 0.65, 1.0)),
    "staff": dict(yaw=22, lean=43, span=0.6, tint=(1.0, 0.62, 0.18)),
    "wand": dict(yaw=22, lean=43, span=0.42, tint=(1.0, 0.5, 0.8)),
    "runehands": dict(yaw=203, lean=58, pitch=-18, tint=(0.62, 0.35, 1.0)),
    "bow": dict(yaw=-68, lean=42, wide=1.35, tint=(0.6, 0.9, 0.5)),
}
# Upright, for the arts: the span shown and its middle, both in metres (`paint.glsl.ts` knows them).
UPRIGHT = {"katana": (1.3, 0.35), "longsword": (1.3, 0.38), "greataxe": (1.8, 0.42), "spear": (2.4, 0.42)}


def load(folder, name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, f"{name}.glb"))
    metals()
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def turn(objects, matrix):
    bpy.context.view_layer.update()
    tops = [o for o in bpy.context.scene.objects if o.parent is None and (o in objects or any(c in objects for c in o.children_recursive))]
    for o in tops:
        o.matrix_world = matrix @ o.matrix_world


def rotation(yaw=0.0, lean=0.0, pitch=0.0):
    r = math.radians
    return Matrix.Rotation(r(lean), 4, "Y") @ Matrix.Rotation(r(pitch), 4, "X") @ Matrix.Rotation(r(yaw), 4, "Z")


def bounds(objects):
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in objects for v in o.data.vertices]
    lo = Vector(min(p[i] for p in pts) for i in range(3))
    hi = Vector(max(p[i] for p in pts) for i in range(3))
    return lo, hi


def weapon(folder, name, out):
    v = WEAPONS[name]
    objects = load(folder, name)
    stage(v["tint"])
    wide = Matrix.Diagonal((v.get("wide", 1), v.get("wide", 1), 1, 1))
    m = rotation(v["yaw"], v["lean"], v.get("pitch", 0)) @ wide
    if name == "twinblades":
        # One blade and its twin, crossed below the middle.
        twins = []
        for o in objects:
            c = o.copy()
            bpy.context.scene.collection.objects.link(c)
            c.parent = None
            c.matrix_world = o.matrix_world.copy()
            twins.append(c)
        base = {o: o.matrix_world.copy() for o in twins}
        turn(objects, Matrix.Translation((-0.2, 0.05, 0)) @ m)
        flip = Matrix.Translation((0.2, -0.05, 0)) @ rotation(-v["yaw"] + 180, -v["lean"]) @ wide
        for o in twins:
            o.matrix_world = flip @ base[o]
        lo, hi = bounds(objects + twins)
        s = v["span"]
        shoot(os.path.join(out, f"{name}.png"), Vector(((lo.x + hi.x) / 2, 0, hi.z - s * 0.49)), s)
    elif "span" not in v:
        turn(objects, m)
        lo, hi = bounds(objects)
        shoot(os.path.join(out, f"{name}.png"), (lo + hi) / 2, max(hi.x - lo.x, hi.z - lo.z) * 1.04)
    else:
        turn(objects, m)
        lo, hi = bounds(objects)
        # The head in the upper right corner, the shaft running out below.
        s = v["span"]
        shoot(os.path.join(out, f"{name}.png"), Vector((hi.x - s * 0.48, 0, hi.z - s * 0.48)), s)
    print("ICON", name, [round(c, 3) for c in (*lo, *hi)])
    if name in UPRIGHT:
        objects = load(folder, name)
        stage(v["tint"])
        turn(objects, rotation(v["yaw"]) @ wide)
        span, at = UPRIGHT[name]
        bpy.context.scene.render.resolution_x = bpy.context.scene.render.resolution_y = 1200
        shoot(os.path.join(out, f"art-{name}.png"), (0, 0, at), span)


# -- shapes --------------------------------------------------------------

def mesh(name, verts, faces, mat, smooth=True, bevel=0.0, subdivide=0, at=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if at is not None:
        o.matrix_world = at
    for poly in me.polygons:
        poly.use_smooth = smooth
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, 3, "ANGLE"
    if subdivide:
        mod = o.modifiers.new("s", "SUBSURF")
        mod.levels = mod.render_levels = subdivide
    return o


def tube(name, rings, mat, closed=False, caps=False, **kw):
    """Skin over rings of the same number of points."""
    n, verts, faces = len(rings[0]), [p for r in rings for p in r], []
    for i in range(len(rings) - (0 if closed else 1)):
        j = (i + 1) % len(rings)
        for k in range(n):
            faces.append((i * n + k, i * n + (k + 1) % n, j * n + (k + 1) % n, j * n + k))
    if caps:
        faces += [tuple(range(n))[::-1], tuple((len(rings) - 1) * n + k for k in range(n))]
    return mesh(name, verts, faces, mat, **kw)


def lathe(name, profile, mat, steps=64, wave=None, **kw):
    """Turned about Z: [(radius, height)…]; `wave(angle, i)` scales the radius."""
    rings = []
    for i, (r, z) in enumerate(profile):
        ring = []
        for k in range(steps):
            a = k / steps * TAU
            s = wave(a, i) if wave else 1
            ring.append((math.cos(a) * r * s, math.sin(a) * r * s, z))
        rings.append(ring)
    return tube(name, rings, mat, **kw)


def wire(name, path, radius, mat, closed=False, segments=12, **kw):
    pts = [Vector(p) for p in path]
    rings = []
    for i, p in enumerate(pts):
        a = pts[i - 1] if i or closed else p
        b = pts[(i + 1) % len(pts)] if i < len(pts) - 1 or closed else p
        d = (b - a).normalized()
        side = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized()
        up = side.cross(d)
        r = radius(i / max(1, len(pts) - 1)) if callable(radius) else radius
        rings.append([p + side * (math.cos(k / segments * TAU) * r) + up * (math.sin(k / segments * TAU) * r) for k in range(segments)])
    return tube(name, rings, mat, closed=closed, caps=not closed, **kw)


def plate(name, outline, front, thick, mat, **kw):
    """A flat shape in XZ, `front(x, z)` how far it bulges toward the viewer."""
    n = len(outline)
    cx, cz = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    verts, faces, steps = [], [], 10
    for s in range(1, steps + 1):
        for x, z in outline:
            px, pz = cx + (x - cx) * s / steps, cz + (z - cz) * s / steps
            verts.append((px, -front(px, pz), pz))
    verts.append((cx, -front(cx, cz), cz))
    for k in range(n):
        faces.append((n * steps, k, (k + 1) % n))
        for s in range(steps - 1):
            faces.append((s * n + k, (s + 1) * n + k, (s + 1) * n + (k + 1) % n, s * n + (k + 1) % n))
    back = len(verts)
    verts += [(x, -front(x, z) + thick, z) for x, z in outline]
    for k in range(n):
        faces.append(((steps - 1) * n + k, back + k, back + (k + 1) % n, (steps - 1) * n + (k + 1) % n))
    return mesh(name, verts, faces, mat, **kw)


def gem(name, at, r, mat, sides=8, deep=0.55, tall=1.0):
    """A cut stone facing the viewer: table, crown, girdle."""
    rings = []
    for rad, y in ((1, 0), (1, -0.12), (0.62, -deep)):
        rings.append([(at[0] + math.cos((k + 0.5) / sides * TAU) * r * rad, at[1] + y * r, at[2] + math.sin((k + 0.5) / sides * TAU) * r * rad * tall) for k in range(sides)])
    return tube(name, rings, mat, caps=True, smooth=False)


def ray_star(name, at, points, long, waist, half, mat, turn=0.0):
    rim = []
    for k in range(points * 2):
        a, r = k / (points * 2) * TAU + math.pi / 2 + turn, waist if k % 2 else (long if k % 4 == 0 else long * 0.74)
        rim.append((at[0] + math.cos(a) * r, at[1], at[2] + math.sin(a) * r))
    n = len(rim)
    return mesh(name, rim + [(at[0], at[1] - half, at[2])], [(k, (k + 1) % n, n) for k in range(n)], mat, smooth=False)


def ball(name, at, r, mat, squash=(1, 1, 1)):
    o = lathe(name, [(math.sin(i / 24 * math.pi) * r + 1e-5, -math.cos(i / 24 * math.pi) * r) for i in range(25)], mat, steps=48)
    o.matrix_world = Matrix.Translation(at) @ Matrix.Diagonal((*squash, 1))
    return o


def smooth_line(points, n=8):
    pts = [Vector(p) for p in points]
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t**3))
    return [*out, pts[-1]]


def group(matrix, objects):
    bpy.context.view_layer.update()
    for o in objects:
        o.matrix_world = matrix @ o.matrix_world


def palette():
    return dict(
        steel=material("p-steel", 0xD5DEE8, 1, 0.2), gold=material("p-gold", 0xE6BE72, 1, 0.22), old=material("p-old", 0xA87B3C, 1, 0.34),
        dark=material("p-dark", (0.035, 0.045, 0.075, 1), 0.85, 0.3, coat=0.5), ivory=material("p-ivory", 0xF3EBDB, 0, 0.34, coat=0.5),
        blue=material("p-blue", (0.02, 0.32, 0.95, 1), 0.3, 0.1, glow=0.22, coat=1), amber=material("p-amber", (1.0, 0.27, 0.02, 1), 0.3, 0.1, glow=0.4, coat=1),
        star=material("p-star", (1.0, 0.78, 0.36, 1), 0, 0.3, glow=2.6),
    )


# -- worn things ---------------------------------------------------------

def offhand(p):
    """A kite shield of night enamel in a gold frame, a rayed sun on it, a stone that shines."""
    side = smooth_line([(0.0, -0.98), (0.3, -0.62), (0.56, -0.12), (0.63, 0.38), (0.58, 0.68), (0.3, 0.66), (0.0, 0.86)], 7)
    outline = [(v.x, v.y) for v in (Vector((q[0], q[1])) for q in side)]
    outline += [(-x, z) for x, z in reversed(outline[1:-1])]
    bulge = lambda x, z: 0.26 - 0.42 * x * x - 0.08 * z * z  # noqa: E731
    size = lambda s, lift=0.0: ([(x * s, 0.0 + z * s) for x, z in outline], lambda x, z: bulge(x, z) + lift)  # noqa: E731
    o, f = size(1.0)
    plate("frame", o, f, 0.09, p["gold"], bevel=0.02)
    o, f = size(0.88, 0.03)
    plate("field", o, f, 0.05, p["dark"], bevel=0.012)
    o, f = size(0.8, 0.045)
    ring = [(x, -f(x, z), z) for x, z in o]
    wire("line", ring, 0.009, p["gold"], closed=True)
    wire("bind", [(x, -bulge(x, z) - 0.02, z) for x, z in outline], 0.03, p["gold"], closed=True)
    ridge = [(0, -bulge(0, z) - 0.035, z) for z in [0.7 - i * 0.075 for i in range(21)]]
    wire("spine", ridge, lambda t: 0.03 * math.sin(math.pi * (0.08 + 0.84 * t)) + 0.004, p["gold"])
    for s in (1, -1):
        for a, b in (((0.12, 0.18), (0.48, 0.5)), ((0.12, 0.0), (0.46, 0.02)), ((0.1, -0.16), (0.34, -0.36))):
            path = [Vector((s * (a[0] + (b[0] - a[0]) * t), 0, a[1] + (b[1] - a[1]) * t + 0.07 * math.sin(math.pi * t))) for t in [i / 10 for i in range(11)]]
            wire("ray", [(q.x, -bulge(q.x, q.z) - 0.035, q.z) for q in path], lambda t: 0.026 * (1 - t) ** 0.7 + 0.003, p["ivory"])
    ray_star("sun", (0, -0.32, 0.12), 8, 0.33, 0.12, 0.07, p["gold"])
    lathe_ring = [(math.cos(a / 40 * TAU) * 0.15, -0.36, 0.12 + math.sin(a / 40 * TAU) * 0.15) for a in range(40)]
    wire("collar", lathe_ring, 0.02, p["gold"], closed=True)
    gem("stone", (0, -0.37, 0.12), 0.125, p["blue"], 8)
    return rotation(-24, 6, -6), (0.25, 0.6, 1.0)


def circlet(p):
    """A crown like half an astrolabe: a band, winged peaks, one long stone and its star."""
    R = 0.78
    band = []
    for i in range(96):
        a = i / 96 * TAU
        front = max(0.0, math.cos(a + math.pi / 2)) ** 2
        c, s = math.cos(a), math.sin(a)
        h = 0.075 + 0.05 * front
        band.append([(c * (R + dx), s * (R + dx), z + 0.02 * front) for dx, z in ((0, -h), (0.045, -h * 0.8), (0.03, 0), (0.045, h * 0.8), (0, h), (-0.03, 0))])
    tube("band", band, p["gold"], closed=True, bevel=0.006)
    for z in (0.17, -0.12):
        wire("rail", [(math.cos(i / 80 * TAU) * (R + 0.02), math.sin(i / 80 * TAU) * (R + 0.02), z) for i in range(80)], 0.014, p["ivory"], closed=True)
    for k in range(-3, 4):
        a = -math.pi / 2 + k * 0.36
        tall = 0.86 - 0.13 * abs(k)
        c, s = math.cos(a), math.sin(a)
        t = Vector((-s, c, 0))
        root = Vector((c, s, 0)) * (R + 0.02)
        lean = 0.12 * k
        w = 0.125
        verts = [root - t * w, root + t * w, root + Vector((0, 0, tall)) + t * lean + Vector((c, s, 0)) * 0.12, root + Vector((c, s, 0)) * 0.075 + Vector((0, 0, 0.12))]
        verts = [tuple(v) for v in verts]
        mesh("peak", verts, [(0, 3, 2), (3, 1, 2), (0, 1, 3), (1, 0, 2)], p["gold"] if k % 2 == 0 else p["ivory"], smooth=False, bevel=0.008)
        if k:
            ball("bead", tuple(root + Vector((c, s, 0)) * 0.05), 0.05, p["blue"] if k % 2 else p["amber"])
    gem("stone", (0, -R - 0.12, 0.14), 0.17, p["blue"], 6, 0.5, 1.7)
    wire("claw", [(math.sin(i / 32 * TAU) * 0.18, -R - 0.11, 0.14 + math.cos(i / 32 * TAU) * 0.3) for i in range(32)], 0.022, p["gold"], closed=True)
    ray_star("star", (0, -R - 0.05, 0.62), 4, 0.17, 0.045, 0.05, p["star"])
    return rotation(14, 0, 13), (0.35, 0.65, 1.0)


def charm(p):
    """A sun on a chain: rays in two metals round a stone of amber, a hoop with ticks about it."""
    for i in range(30):
        t = i / 29
        a = math.pi * (-0.42 + 1.84 * t)
        at = Vector((math.cos(a) * 0.52, 0.0, 0.56 + math.sin(a) * 0.46))
        d = Vector((-math.sin(a) * 0.52, 0, math.cos(a) * 0.46)).normalized()
        up = Vector((0, 1, 0)) if i % 2 else d.cross(Vector((0, 1, 0)))
        path = [at + d * (math.cos(k / 16 * TAU) * 0.056) + up * (math.sin(k / 16 * TAU) * 0.034) for k in range(16)]
        wire("link", path, 0.0125, p["gold"], closed=True, segments=8)
    o = (0, 0, -0.32)
    ray_star("rays", o, 8, 0.6, 0.2, 0.12, p["gold"])
    ray_star("back", (0, 0.03, -0.32), 8, 0.45, 0.24, 0.1, p["ivory"], turn=TAU / 32)
    circle = lambda r, y, n=56: [(math.cos(i / n * TAU) * r, y, o[2] + math.sin(i / n * TAU) * r) for i in range(n)]  # noqa: E731
    wire("hoop", circle(0.43, -0.02), 0.022, p["gold"], closed=True)
    wire("collar", circle(0.235, -0.09), 0.035, p["gold"], closed=True)
    for k in range(24):
        a = k / 24 * TAU
        ball("tick", (math.cos(a) * 0.43, -0.045, o[2] + math.sin(a) * 0.43), 0.02 if k % 6 else 0.036, p["ivory"])
    stone = ball("stone", (0, -0.1, o[2]), 0.21, p["amber"], (1, 0.55, 1))
    stone.data.materials[0] = p["amber"]
    ray_star("heart", (0, -0.215, o[2]), 4, 0.13, 0.025, 0.012, p["star"])
    ball("bail", (0, 0, 0.2), 0.055, p["gold"])
    return rotation(14, 5, 0), (1.0, 0.6, 0.2)


def robe(p):
    """A pilgrim's coat, hung on nobody: night violet, ivory lining, gold hems, a stone at the throat."""
    cloth = material("cloth", (0.022, 0.012, 0.085, 1), 0, 0.55, sheen=0.25, bump=0.12, bump_scale=60)
    inner = material("lining", 0xE9DFCB, 0, 0.6, sheen=0.3)
    red = material("sash", (0.32, 0.02, 0.09, 1), 0, 0.5, sheen=0.4)
    N = 128

    def body(t):
        z = 0.72 - 1.62 * t
        w = 0.17 + 0.23 * min(1, t / 0.1) ** 0.6 - 0.11 * math.exp(-((t - 0.45) / 0.16) ** 2) + 0.42 * max(0, (t - 0.45) / 0.55) ** 1.25
        return z, w

    def fold(a, t):
        f = max(0, (t - 0.42) / 0.58)
        return 1 + f * (0.15 * math.sin(a * 9 + 0.6) + 0.06 * math.sin(a * 17 + 1.8)) + 0.012 * math.sin(a * 5 + t * 14)

    def at(a, t, out=0.0):
        z, w = body(t)
        s = fold(a, t)
        gap = 0.0
        front = -math.sin(a)
        if front > 0 and t > 0.5:
            gap = math.copysign(max(0, 0.16 - abs(math.cos(a))) * (t - 0.5) * 1.2, math.cos(a) or 1)
        return (math.cos(a) * w * s + math.cos(a) * out + gap, math.sin(a) * w * s * 0.62 + math.sin(a) * out, z + 0.04 * math.cos(a * 2) * t)

    ts = [i / 44 for i in range(45)]
    rings = [[at(-math.pi / 2 + k / N * TAU, t) for k in range(N)] for t in ts]
    tube("coat", rings, cloth)
    for t0, t1, mat in ((0.93, 1.0, "gold"), (0.885, 0.9, "gold")):
        tube("hem", [[at(-math.pi / 2 + k / N * TAU, t0 + (t1 - t0) * i / 3, 0.012) for k in range(N)] for i in range(4)], p[mat])
    # The front: an ivory panel, a gold edge each side of it.
    for s in (1, -1):
        edge = [at(-math.pi / 2 + s * (0.2 + 0.12 * t), t, 0.04) for t in ts[2:]]
        wire("edge", edge, 0.02, p["gold"])
    # A standing collar, open at the throat.
    stand = [[(math.cos(a) * r, math.sin(a) * r * 0.75, 0.66 + h * (1 + 0.35 * math.sin(a))) for a in [-math.pi / 2 + 0.55 + (TAU - 1.1) * k / 40 for k in range(41)]] for r, h in ((0.2, 0.0), (0.21, 0.1), (0.27, 0.2), (0.24, 0.2), (0.17, 0.06))]
    tube("collar", stand, cloth)
    wire("rim", [tuple(q) for q in stand[2]], 0.018, p["gold"])
    tube("lining", stand[3:], inner)
    for s in (1, -1):
        lapel = [at(-math.pi / 2 + s * (0.95 - 0.75 * i / 12), 0.02 + 0.33 * (i / 12), 0.045) for i in range(13)]
        wire("lapel", lapel, 0.018, p["gold"])
    tube("panel", [[at(-math.pi / 2 + (k / 12 - 0.5) * 2 * (0.2 + 0.12 * t), t, 0.034 + 0.01 * (k in (0, 12))) for k in range(13)] + [at(-math.pi / 2, t, 0.0)] for t in ts[3:]], inner)
    # Sleeves, wide at the cuff.
    for s in (1, -1):
        a, b = Vector((0.3 * s, 0, 0.56)), Vector((0.78 * s, -0.1, -0.1))
        d = (b - a).normalized()
        side = d.cross(Vector((0, 1, 0))).normalized()
        for name, lo, hi, out, mat in (("sleeve", 0.0, 1.0, 0.0, cloth), ("cuff", 0.86, 1.0, 0.014, p["gold"]), ("inner", 0.97, 1.02, -0.02, inner)):
            r2 = []
            for i in range(25):
                t = lo + (hi - lo) * i / 24
                c = a + (b - a) * t + Vector((0, 0, 0.05 * math.sin(math.pi * t)))
                r = 0.135 + 0.11 * t**1.6 + out
                r2.append([c + side * (math.cos(k / 48 * TAU) * r * (1 + 0.06 * math.sin(k / 48 * TAU * 5 + t * 9))) + Vector((0, 1, 0)) * (math.sin(k / 48 * TAU) * r * 0.8) - Vector((0, 0, 1)) * (0.16 * t**2 * max(0, -s * math.cos(k / 48 * TAU))) for k in range(48)])
            tube(name, r2, mat)
    sash = [[at(k / N * TAU, 0.4 + 0.1 * i / 5, 0.026 + 0.012 * math.sin(math.pi * i / 5)) for k in range(N)] for i in range(6)]
    tube("sash", sash, red)
    for i in (0.4, 0.5):
        wire("cord", [at(k / N * TAU, i, 0.035) for k in range(N)], 0.014, p["gold"], closed=True)
    x, y, z = at(-math.pi / 2, 0.45, 0.06)
    ray_star("buckle", (0, y - 0.0, z), 8, 0.15, 0.07, 0.04, p["gold"])
    gem("stone", (0, y - 0.03, z), 0.055, p["blue"], 8)
    x, y, z = at(-math.pi / 2, 0.16, 0.06)
    ray_star("clasp", (0, y, z), 4, 0.12, 0.04, 0.04, p["gold"])
    gem("throat", (0, y - 0.03, z), 0.04, p["amber"], 6)
    return rotation(-14, 0, 4), (0.6, 0.4, 1.0)


# -- food and drink ------------------------------------------------------

def draught(p):
    """Sunwell water in a round flask, banded and stoppered: the light is in the water."""
    glass = material("glass", (0.93, 0.98, 1, 1), 0, 0.03, glass=1.0)
    water = material("water", (1.0, 0.2, 0.008, 1), 0, 0.2, glow=0.75, coat=0.6)
    cork = material("cork", 0x8A5A34, 0, 0.85, bump=0.5, bump_scale=25)
    profile = [(0.001, -0.6), (0.22, -0.59), (0.44, -0.46), (0.57, -0.22), (0.58, 0.02), (0.47, 0.25), (0.27, 0.4), (0.165, 0.5), (0.15, 0.7), (0.2, 0.76)]
    line = [(v.x, v.y) for v in smooth_line([(r, z) for r, z in profile], 5)]
    lathe("flask", line, glass)
    body = [(max(0.001, r - 0.045), z + 0.03 * (z < -0.5)) for r, z in line if z < 0.06]
    lathe("sun", [*body, (0.45, 0.075), (0.001, 0.075)], water)
    lathe("stopper", [(0.001, 0.66), (0.14, 0.66), (0.15, 0.8), (0.17, 0.96), (0.15, 0.99), (0.001, 0.99)], cork)
    for z, r in ((0.5, 0.185), (0.74, 0.205)):
        wire("collar", [(math.cos(k / 48 * TAU) * r, math.sin(k / 48 * TAU) * r, z) for k in range(48)], 0.03, p["gold"], closed=True)
    for k in range(4):
        a = k / 4 * TAU + 0.5
        path = [(math.cos(a) * (r + 0.012), math.sin(a) * (r + 0.012), z) for r, z in line if -0.57 < z < 0.52]
        wire("rib", path, 0.014, p["gold"])
    wire("foot", [(math.cos(k / 48 * TAU) * 0.3, math.sin(k / 48 * TAU) * 0.3, -0.59) for k in range(48)], 0.035, p["gold"], closed=True)
    ray_star("label", (0, -0.62, -0.18), 8, 0.2, 0.08, 0.05, p["gold"])
    gem("stone", (0, -0.655, -0.18), 0.06, p["star"], 8)
    random.seed(4)
    for _ in range(14):
        a, r = random.random() * TAU, random.random() * 0.36
        ball("bubble", (math.cos(a) * r, -abs(math.sin(a)) * r - 0.1, random.uniform(-0.4, 0.04)), random.uniform(0.012, 0.03), p["star"])
    return rotation(0, 11, 8), (1.0, 0.55, 0.15)


def fish(p):
    """A silver-blue lake fish, wet: back dark, belly pale, scales that catch the light."""
    skin = material("skin", 0x5FA8C8, 0.45, 0.24, coat=1)
    tree = skin.node_tree
    b = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex, sep, ramp = tree.nodes.new("ShaderNodeTexCoord"), tree.nodes.new("ShaderNodeSeparateXYZ"), tree.nodes.new("ShaderNodeValToRGB")
    add = tree.nodes.new("ShaderNodeMath")
    add.operation = "MULTIPLY_ADD"
    add.inputs[1].default_value, add.inputs[2].default_value = 1.25, 0.5
    tree.links.new(tex.outputs["Object"], sep.inputs[0])
    tree.links.new(sep.outputs[2], add.inputs[0])
    tree.links.new(add.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], b.inputs["Base Color"])
    e = ramp.color_ramp.elements
    while len(e) < 5:
        e.new(0.5)
    for el, (pos, col) in zip(e, [(0.1, 0xF4F7F2), (0.4, 0xDCEBEA), (0.5, 0x7CD0DA), (0.62, 0x2C7FA6), (0.9, 0x123A5C)]):
        el.position, el.color = pos, srgb(col)
    vor, bump, mapping = tree.nodes.new("ShaderNodeTexVoronoi"), tree.nodes.new("ShaderNodeBump"), tree.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (13, 0.01, 17)
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.6, 0.02
    tree.links.new(tex.outputs["Object"], mapping.inputs[0])
    tree.links.new(mapping.outputs[0], vor.inputs[0])
    tree.links.new(vor.outputs[0], bump.inputs["Height"])
    tree.links.new(bump.outputs[0], b.inputs["Normal"])
    fin = material("fin", 0x3FA9C4, 0.5, 0.25, coat=1)
    prof = smooth_line([(0.0, 0.004), (0.06, 0.1), (0.2, 0.2), (0.45, 0.29), (0.75, 0.3), (1.05, 0.22), (1.3, 0.12), (1.48, 0.07)], 6)
    bend = lambda x: 0.1 * math.sin(x * 2.0)  # noqa: E731
    rings = [[(0.72 - v.x, math.cos(k / 40 * TAU) * v.y * 0.5, math.sin(k / 40 * TAU) * v.y * (1.05 if k < 20 else 0.95) + bend(v.x)) for k in range(40)] for v in prof]
    tube("body", rings, skin, caps=True)

    def fan(name, root0, root1, tips, y=0.0, out=0.0):
        tips = [tuple(q) for q in smooth_line([(t[0], 0, t[1]) for t in tips], 4)]
        tips = [(q[0] + (0.0 if i % 4 else -0.03), q[2]) for i, q in enumerate(tips)]
        n = len(tips)
        verts, faces = [], []
        for i, t in enumerate(tips):
            k = i / (n - 1)
            r = Vector(root0).lerp(Vector(root1), k)
            z = 0.012 * (i % 2)
            verts += [(r.x, y - z, r.y), (t[0], y - out - z, t[1])]
        for i in range(n - 1):
            faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        o = mesh(name, verts, faces, fin)
        mod = o.modifiers.new("t", "SOLIDIFY")
        mod.thickness = 0.014

    base = bend(1.48)
    fan("tail", (-0.74, base + 0.06), (-0.74, base - 0.06), [(-1.2, base + 0.42), (-1.12, base + 0.3), (-1.06, base + 0.18), (-1.0, base + 0.05), (-1.02, base - 0.08), (-1.1, base - 0.2), (-1.2, base - 0.34)])
    fan("back", (0.3, 0.34), (-0.42, 0.27), [(0.06, 0.6), (-0.06, 0.58), (-0.18, 0.53), (-0.3, 0.47), (-0.42, 0.42), (-0.52, 0.38)])
    fan("under", (0.0, -0.2), (-0.35, -0.08), [(-0.12, -0.42), (-0.24, -0.38), (-0.34, -0.31), (-0.46, -0.22)])
    fan("side", (0.24, -0.02), (0.2, -0.1), [(-0.08, 0.04), (-0.12, -0.04), (-0.12, -0.13), (-0.06, -0.21)], y=-0.13, out=0.07)
    for s in (-1,):
        ball("eye", (0.5, s * 0.085, 0.09), 0.056, material("eye", 0xF3D27A, 0.6, 0.15, coat=1), (1, 0.5, 1))
        ball("pupil", (0.505, s * 0.108, 0.092), 0.034, material("pupil", 0x05070C, 0, 0.05, coat=1), (1, 0.4, 1))
    wire("gill", [(0.36 - 0.05 * math.sin(i / 10 * math.pi), -0.13 - 0.018 * math.sin(i / 10 * math.pi), 0.17 - 0.28 * i / 10) for i in range(11)], 0.01, material("gill", 0x174B68, 0.2, 0.4))
    return rotation(0, -26, 0), (0.3, 0.75, 1.0)


def meat(p):
    """A roast leg on the bone, glazed and scored."""
    crust = material("crust", 0x9A4116, 0, 0.3, coat=0.45, bump=0.8, bump_scale=9, sub=0.0)
    tree = crust.node_tree
    b = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    noise = next(n for n in tree.nodes if n.type == "TEX_NOISE")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    tree.links.new(noise.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], b.inputs["Base Color"])
    e = ramp.color_ramp.elements
    while len(e) < 4:
        e.new(0.5)
    for el, (pos, col) in zip(e, [(0.3, 0x4A1608), (0.45, 0x9A3D12), (0.6, 0xCB6A22), (0.75, 0xE79A45)]):
        el.position, el.color = pos, srgb(col)
    bone = material("bone", 0xF0E2C6, 0, 0.4, coat=0.3)
    prof = smooth_line([(0.05, -0.36), (0.13, -0.3), (0.2, -0.14), (0.34, 0.08), (0.47, 0.34), (0.47, 0.6), (0.34, 0.8), (0.14, 0.9), (0.002, 0.92)], 6)
    lathe("leg", [(v.x, v.y) for v in prof], crust, wave=lambda a, i: 1 + 0.05 * math.sin(a * 3 + 1) + 0.02 * math.sin(a * 7 + i * 0.4))
    lathe("bone", [(0.001, -0.95), (0.06, -0.92), (0.062, -0.6), (0.068, -0.25)], bone)
    for s in (1, -1):
        ball("knob", (0.065 * s, 0, -0.93), 0.1, bone, (1, 0.9, 1.05))
    char = material("char", 0x2A0D05, 0, 0.5)
    for i in range(3):
        z = 0.22 + i * 0.2
        r = 0.355 + 0.13 * math.sin(math.pi * min(1, (z + 0.0) / 0.95))
        wire("score", [(math.sin(a) * r * 0.99, -math.cos(a) * r * 0.99, z + 0.12 * a) for a in [-0.85 + 1.7 * k / 14 for k in range(15)]], lambda t: 0.02 * math.sin(math.pi * t) + 0.002, char)
    return rotation(0, 40, 6), (1.0, 0.55, 0.2)


def apple(p):
    """A lacquered red apple with its leaf."""
    peel = material("peel", 0xB5121B, 0, 0.18, coat=1)
    tree = peel.node_tree
    b = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex, mapping, noise, ramp = (tree.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeTexNoise", "ShaderNodeValToRGB"))
    mapping.inputs["Scale"].default_value = (7, 7, 0.9)
    noise.inputs["Detail"].default_value = 6
    for a, c in ((tex.outputs["Object"], mapping.inputs[0]), (mapping.outputs[0], noise.inputs["Vector"]), (noise.outputs[0], ramp.inputs[0]), (ramp.outputs[0], b.inputs["Base Color"])):
        tree.links.new(a, c)
    e = ramp.color_ramp.elements
    e.new(0.5)
    for el, (pos, col) in zip(e, [(0.35, 0x7C0711), (0.55, 0xC51A1C), (0.78, 0xF08A3A)]):
        el.position, el.color = pos, srgb(col)
    prof = smooth_line([(0.002, -0.52), (0.14, -0.6), (0.34, -0.56), (0.55, -0.3), (0.67, 0.08), (0.6, 0.4), (0.38, 0.55), (0.17, 0.5), (0.05, 0.38), (0.002, 0.34)], 7)
    lathe("apple", [(max(0.002, v.x), v.y) for v in prof], peel, wave=lambda a, i: 1 + 0.035 * math.cos(a * 5 + 0.4) * (1.2 - i / len(prof)))
    wire("stem", smooth_line([(0, 0, 0.32), (0.01, 0, 0.55), (0.06, 0, 0.74), (0.14, 0, 0.86)], 5), lambda t: 0.028 + 0.02 * t**4, material("stem", 0x5B3A20, 0, 0.7))
    leaf = material("leaf", 0x3F9A35, 0, 0.35, coat=0.5)
    rings = []
    for i in range(17):
        t = i / 16
        c = Vector((0.06 + 0.56 * t, -0.08 * math.sin(math.pi * t), 0.66 + 0.24 * math.sin(math.pi * t * 0.8)))
        w = 0.15 * math.sin(math.pi * min(1, t * 0.97 + 0.015)) ** 0.8
        rings.append([tuple(c + Vector((-0.25 * w * s, -0.35 * w * s, w * s + 0.12 * w * abs(s)))) for s in (-1, -0.5, 0, 0.5, 1)])
    n = 5
    mesh("leaf", [q for r in rings for q in r], [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(16) for k in range(4)], leaf, subdivide=1)
    return rotation(0, 6, 12), (1.0, 0.45, 0.3)


# -- finds (#236) --------------------------------------------------------

def facets(name, verts, faces, mats, which):
    """A flat-shaded solid whose face i wears mats[which[i]]."""
    o = mesh(name, verts, faces, mats[0], smooth=False)
    for m in mats[1:]:
        o.data.materials.append(m)
    for poly, k in zip(o.data.polygons, which):
        poly.material_index = k
    return o


def glass(p):
    """Hollow Glass: a shard of smoked glass and its splinter, the Hollow's teal still in it and an ember in its crack."""
    deep = material("h-deep", 0x142B31, 0.55, 0.06, coat=1)
    smoke = material("h-smoke", 0x2A4C55, 0.55, 0.07, glow=0.05, coat=1)
    teal = material("h-teal", 0x2F918E, 0.4, 0.05, glow=0.3, coat=1)
    pale = material("h-pale", 0x74D6CC, 0.3, 0.08, glow=0.35, coat=1)
    edge = material("h-edge", 0xB4EEE6, 0.6, 0.12, glow=0.4)
    ember = material("h-ember", (1.0, 0.07, 0.003, 1), 0, 0.4, glow=0.95)
    # The broken outline, clockwise from the tip; two points of the ridge stand proud of it.
    rim = [(0.12, 1.02), (0.3, 0.5), (0.5, 0.16), (0.44, -0.34), (0.16, -0.92), (-0.1, -0.66), (-0.42, -0.5), (-0.34, 0.04), (-0.3, 0.46)]
    a, b, back = (0.01, -0.27, 0.36), (0.04, -0.25, -0.3), (0.02, 0.16, -0.05)

    def piece(name, mats_front, matrix):
        verts = [(x, 0.0, z) for x, z in rim] + [a, b, back]
        A, B, C, n = len(rim), len(rim) + 1, len(rim) + 2, len(rim)
        front = [(0, A, 1), (1, A, 2), (2, A, B), (2, B, 3), (3, B, 4), (4, B, 5), (5, B, 6), (6, B, 7), (7, B, A), (7, A, 8), (8, A, 0)]
        faces = front + [(i, (i + 1) % n, C) for i in range(n)]
        o = facets(name, verts, faces, [deep, smoke, teal, pale], mats_front + [0] * n)
        o.matrix_world = matrix
        lines = [wire(name + "-rim", [(x, 0.0, z) for x, z in rim], 0.017, edge, closed=True, segments=8)]
        for path in ((rim[0], a, b, rim[4]), (rim[2], a, rim[7]), (b, rim[6])):
            pts = [q if len(q) == 3 else (q[0], 0.0, q[1]) for q in path]
            lines.append(wire(name + "-ridge", pts, 0.008, edge, segments=8))
        for o in lines:
            o.matrix_world = matrix

    piece("shard", [1, 2, 3, 1, 0, 2, 1, 0, 2, 3, 1], Matrix.Identity(4))
    crack = [(-0.03, -0.262, 0.2), (0.1, -0.23, 0.07), (-0.02, -0.268, -0.04), (0.06, -0.258, -0.18), (0.0, -0.235, -0.36), (0.1, -0.15, -0.54)]
    wire("crack", crack, lambda t: 0.036 * math.sin(math.pi * (0.06 + 0.9 * t)) + 0.006, ember, segments=8)
    wire("branch", [(-0.02, -0.268, -0.04), (-0.13, -0.19, -0.12), (-0.17, -0.14, -0.24)], lambda t: 0.016 * (1 - t) + 0.003, ember, segments=8)
    piece("splinter", [2, 3, 1, 2, 1, 0, 1, 2, 0, 1, 2], Matrix.Translation((0.55, -0.12, -0.62)) @ rotation(0, 38, 0) @ Matrix.Scale(0.4, 4))
    return rotation(14, 20, 6), (0.25, 0.95, 0.85)


def shell(p):
    """Sunshell: the scallop of `props/sunshell.py`, its nine ribs and growth rings in the same colours, hinge down."""
    ribs, reach, span, k = 9, 0.13, math.radians(150), 7.5
    # The finishing pass lifts pale things: painted a shade deeper than the prop.
    bands = [Vector(srgb(c)[:3]) for c in (0xE2B98C, 0xC86A36, 0xE6C597)]
    cols, rows = ribs * 16, 60

    def point(t, u):
        rib = abs(math.sin(u * math.pi * ribs)) ** 0.7
        a = -span / 2 + span * u
        r = reach * t * (1 + 0.075 * rib * t) * (1 - 0.16 * abs(2 * u - 1) ** 3)
        h = 0.062 * math.sin(math.pi * min(1, t * 0.93 + 0.07) ** 0.72) * (1 - 0.62 * abs(2 * u - 1) ** 2.4) * (0.72 + 0.28 * rib) + 0.006
        return (k * math.sin(a) * r, k * (-math.cos(a) * r + reach * 0.45), k * h)

    verts, tints, faces = [], [], []
    for j in range(rows + 1):
        t = 0.06 + 0.94 * j / rows
        ring = min(2, int(j / rows * 3))
        for i in range(cols + 1):
            u = i / cols
            verts.append(point(t, u))
            rib = abs(math.sin(u * math.pi * ribs)) ** 0.5
            line = 0.74 if j % 10 == 9 else 1.0
            tints.append(bands[ring] * ((0.44 + 0.56 * rib) * line))
    n = cols + 1
    for j in range(rows):
        for i in range(cols):
            faces.append((j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i))
    pearl = material("pearl", 0xF6D9B4, 0, 0.26, coat=0.7)
    tree = pearl.node_tree
    b = next(q for q in tree.nodes if q.type == "BSDF_PRINCIPLED")
    attr = tree.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "tint"
    tree.links.new(attr.outputs["Color"], b.inputs["Base Color"])
    o = mesh("valve", verts, faces, pearl)
    layer = o.data.color_attributes.new("tint", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(tints):
        layer.data[i].color = (*c, 1)
    mod = o.modifiers.new("t", "SOLIDIFY")
    mod.thickness, mod.offset = 0.06, 0
    ear = material("ear", 0xCFA072, 0, 0.3, coat=0.6)
    hinge = k * reach * 0.45
    for s in (-1, 1):
        outline = [(0, -0.026), (0.034 * s, 0.01), (0.03 * s, 0.032), (0, 0.03)]
        pts = [(x * k, hinge + (y - 0.018) * k) for x, y in outline][:: s]
        m = len(pts)
        both = [(x, y, z) for z in (0.0, 0.14) for x, y in pts]
        sides = [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]
        mesh("ear", both, [tuple(range(m))[::-1], tuple(range(m, 2 * m)), *sides], ear, smooth=False, bevel=0.02)
    wire("edge", [point(1.0, i / cols) for i in range(cols + 1)], 0.022, material("lip", 0xEBD3AE, 0, 0.3, coat=0.6), segments=8)
    stand = Matrix.Rotation(math.pi, 4, "Y") @ Matrix.Rotation(math.pi / 2, 4, "X")
    return rotation(20, -16, -8) @ stand, (1.0, 0.66, 0.36)


def mooncap(p):
    """Mooncaps: the tuft of `props/mooncap.py`, three pale caps with freckles, lit from within."""
    k = 8.0
    stem = material("m-stem", 0x948D80, 0, 0.6)
    under = material("m-gills", 0x9FE2FF, 0, 0.5, glow=1.1)
    dot = material("m-dot", 0xF4FBFF, 0, 0.3, glow=0.9)

    def skin(z0, z1):
        """Pale blue, deeper at the crown, lighting itself most at the brim."""
        m = material(f"m-cap-{z0:.2f}", 0x9FD6F2, 0, 0.3, coat=0.35)
        tree = m.node_tree
        b = next(q for q in tree.nodes if q.type == "BSDF_PRINCIPLED")
        tex, sep, rise, ramp = (tree.nodes.new(q) for q in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeMapRange", "ShaderNodeValToRGB"))
        rise.inputs["From Min"].default_value, rise.inputs["From Max"].default_value = z0, z1
        tree.links.new(tex.outputs["Object"], sep.inputs[0])
        tree.links.new(sep.outputs[2], rise.inputs["Value"])
        tree.links.new(rise.outputs[0], ramp.inputs[0])
        e = ramp.color_ramp.elements
        while len(e) < 3:
            e.new(0.5)
        for el, (pos, col) in zip(e, [(0.0, 0xB6EAFF), (0.34, 0x3D93C8), (1.0, 0x163F72)]):
            el.position, el.color = pos, srgb(col)
        tree.links.new(ramp.outputs[0], b.inputs["Base Color"])
        tree.links.new(ramp.outputs[0], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = 0.16
        return m

    def one(at, height, cap, lean):
        def bend(z):
            return Vector((at[0] + lean[0] * z * z, at[1] + lean[1] * z * z, 0)) * k

        def turned(name, profile, mat, **kw):
            line = smooth_line([(r, 0, z) for r, z in profile], 5)
            rings = []
            for q in line:
                c = bend(q.z)
                rings.append([(c.x + math.cos(i / 48 * TAU) * max(0.0004, q.x) * k, c.y + math.sin(i / 48 * TAU) * max(0.0004, q.x) * k, q.z * k) for i in range(48)])
            return tube(name, rings, mat, caps=True, **kw)

        r = 0.017 + cap * 0.08
        turned("stem", [(r * 1.6, 0), (r * 1.1, height * 0.2), (r * 0.82, height * 0.6), (r, height * 0.92)], stem)
        z = height * 0.84
        turned("gills", [(cap * 0.2, z + cap * 0.06), (cap * 0.88, z - cap * 0.03), (cap * 0.9, z + cap * 0.02)], under)
        turned("cap", [(cap * 0.86, z - cap * 0.02), (cap, z + cap * 0.06), (cap * 0.97, z + cap * 0.26), (cap * 0.8, z + cap * 0.52), (cap * 0.5, z + cap * 0.72), (cap * 0.16, z + cap * 0.81), (0.0, z + cap * 0.82)], skin(z * k, (z + cap * 0.82) * k))
        c = bend(z)
        for a, t, s in ((-1.85, 0.52, 0.17), (-0.7, 0.72, 0.12), (-2.6, 0.76, 0.11), (-0.95, 0.22, 0.1), (0.6, 0.55, 0.13)):
            x, y = c.x + math.cos(a) * cap * t * k, c.y + math.sin(a) * cap * t * k
            h = (z + cap * (0.9 - 0.53 * t * t)) * k
            ball("dot", (x, y, h), cap * s * k, dot, (1, 1, 0.45))

    one((0, 0), 0.2, 0.085, (0.5, -0.3))
    one((0.09, -0.02), 0.125, 0.058, (1.6, -0.6))
    one((-0.082, -0.012), 0.085, 0.045, (-2.6, -1.0))
    return rotation(0, 0, 23), (0.35, 0.74, 1.0)


THINGS = {f.__name__: f for f in (offhand, robe, circlet, charm, draught, fish, meat, apple, glass, shell, mooncap)}


def thing(name, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    matrix, tint = THINGS[name](palette())
    objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    group(matrix, objects)
    lo, hi = bounds(objects)
    group(Matrix.Scale(1.7 / max(hi.x - lo.x, hi.z - lo.z), 4) @ Matrix.Translation(-(lo + hi) / 2), objects)
    stage(tint)
    shoot(os.path.join(out, f"{name}.png"), (0, 0, 0), 1.8)
    print("ICON", name)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("names", nargs="*", default=[])
    ap.add_argument("--glb", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args(argv)
    out = os.path.abspath(args.out)
    for name in args.names or [*WEAPONS, *THINGS]:
        if name in WEAPONS:
            weapon(os.path.abspath(args.glb), name, out)
        else:
            thing(name, out)


main()
