"""The Hollow Court (#152): blender -b -P court.py -- <raw.glb> [preview.png]

What stands round the floor where the Warden is fought: the champions who came
before, turned to stone on their swords, a broken colonnade, black teeth of
rock, and the dead sun's ring. Statues are built from simple solids, melted
into one skin (voxel remesh), then worn and painted. z up, facing -y.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import cove
import kit
import stone
from kit import Soup, fbm, noise, place, ridged, srgb

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
BASALT = (srgb(0x17151A), srgb(0x36323A), srgb(0x6E666A))
STATUE = (srgb(0x25232A), srgb(0x575257), srgb(0x988E88))
total = 0


def put(name, soup, ember=False):
    global total
    if ember:
        soup.c = [np.concatenate([np.broadcast_to(np.array(srgb(0xFF4A12)) * 1.6, (len(c), 3)), np.ones((len(c), 1))], 1).astype(np.float32) for c in soup.c]
    place(soup.mesh(name), name=name)
    total += soup.tris()
    print(f"{name:14s} {soup.tris()}")


# ------------------------------------------------------------------ solids


class Solids:
    """Closed simple shapes that will be melted into one."""

    def __init__(self):
        self.bm = bmesh.new()

    def _done(self, geo, m):
        bmesh.ops.transform(self.bm, matrix=m, verts=[g for g in geo["verts"]])

    def limb(self, a, b, ra, rb, sides=20):
        a, b = Vector(a), Vector(b)
        d = b - a
        geo = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=sides, radius1=ra, radius2=rb, depth=d.length)
        self._done(geo, Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
        self.ball(a, (ra,) * 3)
        self.ball(b, (rb,) * 3)

    def cone(self, a, b, ra, rb, sides=8, twist=0.0):
        a, b = Vector(a), Vector(b)
        d = b - a
        geo = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=sides, radius1=ra, radius2=rb, depth=d.length)
        self._done(geo, Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Rotation(twist, 4, "Z"))

    def ball(self, at, r, rot=(0, 0, 0)):
        geo = bmesh.ops.create_uvsphere(self.bm, u_segments=24, v_segments=14, radius=1)
        self._done(geo, Matrix.Translation(at) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((*r, 1)))

    def box(self, at, size, rot=(0, 0, 0)):
        geo = bmesh.ops.create_cube(self.bm, size=1)
        self._done(geo, Matrix.Translation(at) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((*size, 1)))

    def loft(self, rows):
        """Closed rings of the same count, one above the other, capped."""
        rings = [[self.bm.verts.new(p) for p in row] for row in rows]
        n = len(rings[0])
        for lo, hi in zip(rings, rings[1:]):
            for i in range(n):
                self.bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
        self.bm.faces.new(rings[0][::-1])
        self.bm.faces.new(rings[-1])

    def melt(self, scale, voxel, tris, wear):
        """One skin over everything, moved by `wear(v, n) → v`, thinned to about `tris`. Metres after `scale`."""
        bmesh.ops.scale(self.bm, vec=(scale,) * 3, verts=self.bm.verts[:])
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces[:])
        me = bpy.data.meshes.new("melt")
        self.bm.to_mesh(me)
        self.bm.free()
        ob = bpy.data.objects.new("melt", me)
        bpy.context.scene.collection.objects.link(ob)

        def bake(kind, **kw):
            nonlocal me
            mod = ob.modifiers.new("m", kind)
            for k, v in kw.items():
                setattr(mod, k, v)
            new = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            ob.modifiers.clear()
            ob.data = me = new

        bake("REMESH", mode="VOXEL", voxel_size=voxel, use_smooth_shade=True)
        v = np.empty(len(me.vertices) * 3)
        n = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", v)
        me.vertex_normals.foreach_get("vector", n)
        v = wear(v.reshape(-1, 3), n.reshape(-1, 3))
        me.vertices.foreach_set("co", v.ravel())
        me.update()
        bake("TRIANGULATE")
        bake("DECIMATE", ratio=min(1, tris / len(me.polygons)))
        v = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", v)
        f = np.empty(len(me.polygons) * 3, np.int32)
        me.polygons.foreach_get("vertices", f)
        bpy.data.objects.remove(ob)
        return v.reshape(-1, 3), f.reshape(-1, 3)


def carved(v, f, pal, seed, wear=2.6):
    n = stone.normals(v, f)
    c = stone.paint(v, f, n, pal, seed, None, wear=wear)
    # Soot gathers low and in what looks down.
    c = c * np.clip(0.62 + 0.38 * n[:, 2] * 0.5 + 0.3 * np.clip(v[:, 2] / max(v[:, 2].max(), 1), 0, 1) + 0.12, 0.45, 1.1)[:, None]
    return Soup().add(v, f, np.concatenate([c, np.zeros((len(c), 1))], 1), n=n)


# ------------------------------------------------------------------ the champions


def cape(s, rnd, torn):
    """From the shoulders down the back and out over the ground, in heavy folds."""
    rows = []
    for k in range(15):
        t = k / 14
        z = 1.1 - 1.1 * t + 0.0
        half = 0.2 + 0.24 * t ** 0.8
        back = 0.1 + 0.2 * t + 0.42 * t ** 4
        ring = []
        m = 44
        for i in range(m):
            u = i / (m - 1) * 2 - 1
            fold = 0.032 * (0.25 + t) * math.sin(u * 15 + 1.3 * math.sin(t * 3 + rnd[0]) + rnd[1])
            ring.append((u * half * (1 + 0.1 * t), back - 0.17 * u * u * (1 - 0.35 * t) + fold, z))
        inner = [(x * 0.94, y - 0.05, z) for x, y, _ in ring[::-1]]
        rows.append(ring + inner)
    s.loft(rows[::-1])


def helm(s, kind):
    at = Vector((0, -0.17, 1.3))
    bow = 0.5
    s.ball(at, (0.103, 0.125, 0.14), (bow, 0, 0))
    # Face plate drawn to a keel, a brow over the dark of the visor.
    s.cone(at + Vector((0, -0.045, 0.03)), at + Vector((0, -0.075, -0.15)), 0.104, 0.052, 6, math.pi / 6)
    s.box(at + Vector((0, -0.112, 0.055)), (0.2, 0.05, 0.022), (bow, 0, 0))
    s.box(at + Vector((0, -0.135, -0.03)), (0.018, 0.03, 0.17), (0.2, 0, 0))
    s.cone(at + Vector((0, 0.02, -0.1)), at + Vector((0, 0.03, -0.17)), 0.12, 0.155, 14)
    s.limb(at + Vector((0, 0.06, -0.08)), (0, -0.04, 1.1), 0.085, 0.12)
    if kind == "crown":
        for i in range(9):
            a = i / 9 * math.tau
            d = Vector((math.sin(a) * 0.105, math.cos(a) * 0.12, 0.06))
            s.cone(at + d, at + d * 1.42 + Vector((0, -0.03, 0.15 + 0.07 * (i % 2 == 0))), 0.027, 0.006, 5)
    elif kind == "wings":
        for sd in (-1, 1):
            # Two great horns, swept back and up.
            path = [Vector((sd * x, y, z)) for x, y, z in ((0.09, -0.02, 0.05), (0.19, 0.04, 0.08), (0.25, 0.12, 0.17), (0.25, 0.17, 0.3), (0.2, 0.17, 0.42))]
            for j, (a, b) in enumerate(zip(path, path[1:])):
                s.cone(at + a, at + b, 0.05 - 0.011 * j, 0.041 - 0.011 * j, 7)
                s.ball(at + b, (0.041 - 0.011 * j,) * 3)
    else:
        for j in range(6):
            t = j / 5
            s.cone(at + Vector((0, -0.09 + 0.2 * t, 0.1)), at + Vector((0, -0.07 + 0.36 * t, 0.29 - 0.17 * t * t)), 0.034, 0.016, 6)


def champion(name, kind, seed, headless=False, arm=True):
    """On one knee, both hands on a planted greatsword, head bowed toward the floor."""
    s = Solids()
    rnd = np.random.default_rng(seed).uniform(0, 6, 4)
    # Legs: the right knee down, the left foot forward.
    s.limb((0.12, 0.04, 0.55), (0.17, -0.06, 0.1), 0.115, 0.085)
    s.limb((0.17, -0.06, 0.09), (0.16, 0.42, 0.07), 0.085, 0.055)
    s.box((0.16, 0.47, 0.07), (0.1, 0.09, 0.14))
    s.limb((-0.12, 0.04, 0.55), (-0.23, -0.4, 0.56), 0.12, 0.085)
    s.limb((-0.23, -0.4, 0.55), (-0.23, -0.36, 0.08), 0.082, 0.06)
    s.ball((-0.23, -0.46, 0.05), (0.07, 0.17, 0.06))
    # Knee cops with their fans, greaves.
    s.ball((-0.23, -0.44, 0.58), (0.1, 0.085, 0.105))
    s.box((-0.32, -0.41, 0.57), (0.03, 0.15, 0.13), (0, 0.3, 0))
    s.cone((-0.23, -0.5, 0.6), (-0.23, -0.57, 0.66), 0.04, 0.008, 6)
    s.cone((-0.23, -0.44, 0.47), (-0.23, -0.41, 0.14), 0.05, 0.04, 6)
    # Hips: a belt and two tiers of tassets.
    s.ball((0, 0.03, 0.57), (0.21, 0.17, 0.14))
    s.cone((0, 0.02, 0.6), (0, 0.0, 0.68), 0.21, 0.185, 14)
    for i in range(9):
        a = (i / 8 - 0.5) * 3.7
        d = Vector((math.sin(a) * 0.225, 0.03 - math.cos(a) * 0.18, 0))
        s.box(d + Vector((0, 0, 0.55)), (0.13, 0.035, 0.17), (0.32 * math.cos(a), 0.32 * math.sin(a), a))
        s.box(d * 1.13 + Vector((0, 0, 0.43)), (0.115, 0.03, 0.14), (0.42 * math.cos(a), 0.42 * math.sin(a), a))
    # Breastplate: deep-chested, a keel down its middle.
    s.limb((0, 0.03, 0.66), (0, -0.02, 0.9), 0.155, 0.19)
    s.ball((0, -0.04, 0.95), (0.245, 0.175, 0.19), (0.2, 0, 0))
    s.cone((0, -0.17, 0.74), (0, -0.2, 1.06), 0.03, 0.045, 4)
    s.cone((0, -0.03, 1.07), (0, -0.07, 1.17), 0.15, 0.115, 16)
    # Arms, in to the hilt.
    grip = Vector((0, -0.5, 0.95))
    for sd in (-1, 1):
        if sd > 0 and not arm:
            s.limb((sd * 0.24, -0.05, 1.06), (sd * 0.31, -0.09, 0.95), 0.085, 0.075)
        else:
            elbow = Vector((sd * 0.35, -0.22, 0.84))
            s.limb((sd * 0.25, -0.05, 1.05), elbow, 0.08, 0.068)
            s.limb(elbow, grip + Vector((sd * 0.05, 0.03, 0.02 * sd)), 0.07, 0.05)
            s.ball(elbow + Vector((sd * 0.02, 0.03, 0)), (0.085, 0.085, 0.085))
            s.cone(elbow, elbow + Vector((sd * 0.09, 0.1, 0.02)), 0.05, 0.01, 6)
            s.ball(grip + Vector((sd * 0.025, 0.0, 0.025 * sd)), (0.062, 0.06, 0.05))
        # Pauldrons: three lames, one over the other.
        for j in range(3):
            s.ball((sd * (0.265 + 0.035 * j), -0.05, 1.12 - 0.066 * j), (0.135 - 0.008 * j, 0.15 - 0.01 * j, 0.062), (0, sd * (0.5 + 0.16 * j), 0))
        s.cone((sd * 0.3, -0.04, 1.14), (sd * 0.41, 0.0, 1.3), 0.05, 0.008, 6)
    cape(s, rnd, False)
    if headless:
        s.limb((0, -0.04, 1.1), (0.02, -0.08, 1.21), 0.12, 0.075)
    else:
        helm(s, kind)
    # The sword it kneels on.
    s.loft([[(x * w, -0.5 + y * d, z) for x, y in ((-1, 0), (-0.35, -1), (0.35, -1), (1, 0), (0.35, 1), (-0.35, 1))] for z, w, d in ((-0.1, 0.045, 0.022), (0.1, 0.062, 0.03), (0.78, 0.078, 0.036))])
    s.box((0, -0.5, 0.8), (0.42, 0.06, 0.05))
    for sd in (-1, 1):
        s.cone((sd * 0.2, -0.5, 0.8), (sd * 0.27, -0.5, 0.73), 0.036, 0.018, 6)
    s.cone((0, -0.5, 0.8), (0, -0.5, 1.05), 0.03, 0.027, 8)
    s.ball((0, -0.5, 1.07), (0.05, 0.05, 0.05))
    # Its plinth.
    s.cone((0, -0.02, -0.16), (0, -0.02, -0.02), 0.78, 0.74, 12)
    s.cone((0, -0.02, -0.05), (0, -0.02, 0.02), 0.68, 0.66, 12)
    S = 6.7

    def wear(v, n):
        big = fbm(v * 0.55, 1.0, 4, seed)
        chip = np.clip(ridged(v * 0.5 + 3, 1.0, 3, seed + 5) - 0.72, 0, 1)
        v = v + n * (0.05 * big - 0.42 * chip * (0.5 + 0.5 * noise(v * 0.3, 1.0, seed + 8)))[:, None]
        if headless:
            top = 7.75 + 0.35 * noise(v[:, :2] * 1.7, 1.0, seed)
            v[:, 2] = np.minimum(v[:, 2], top)
        if not arm:
            # Broken off in one clean slant.
            cut = 2.02 + 0.2 * noise(v[:, 1:] * 1.6, 1.0, seed + 3) + 0.12 * (v[:, 2] - 6.5)
            v[:, 0] = np.where(v[:, 2] < 7.2, np.minimum(v[:, 0], np.where((v[:, 2] > 5.6), cut, 99)), v[:, 0])
        return v

    v, f = s.melt(S, 0.05, 15000, wear)
    soup = carved(v, f, STATUE, seed)
    if not headless:
        # The dark behind the visor.
        h = v / S
        slit = (h[:, 1] < -0.24) & (np.abs(h[:, 2] - 1.322) < 0.017) & (np.abs(h[:, 0]) < 0.085)
        soup.c[0][slit, :3] *= 0.12
    put(name, soup)


# ------------------------------------------------------------------ the place


def column(name, seed, h, broken):
    s = Solids()
    s.box((0, 0, 0.2), (3.0, 3.0, 0.8))
    s.cone((0, 0, 0.5), (0, 0, 1.0), 1.42, 1.25, 28)
    m = 80
    rows = []
    for k in range(int(h * 2) + 1):
        z = 0.9 + k * 0.5
        r = 1.08 * (1 - 0.12 * k / 24)
        # Drums, parted by a dark joint, and slipped a little on each other.
        drum = int(z // 2.4)
        off = np.random.default_rng(seed * 31 + drum).uniform(-0.05, 0.05, 2)
        rows.append([(math.cos(a) * r * (1 - 0.055 * max(0, math.cos(a * 16)) ** 0.7) + off[0], math.sin(a) * r * (1 - 0.055 * max(0, math.cos(a * 16)) ** 0.7) + off[1], z) for a in np.linspace(0, math.tau, m, endpoint=False)])
    s.loft(rows)
    top = 0.9 + int(h * 2) * 0.5
    if not broken:
        s.cone((0, 0, top - 0.1), (0, 0, top + 0.9), 0.95, 1.55, 24)
        s.box((0, 0, top + 1.2), (3.2, 3.2, 0.7))

    def wear(v, n):
        joint = np.exp(-(((v[:, 2] % 2.4) - 0.0) / 0.07) ** 2) * (v[:, 2] > 1.2) * (v[:, 2] < top)
        chip = np.clip(ridged(v * 0.4 + 1, 1.0, 3, seed) - 0.66, 0, 1)
        v = v + n * (0.04 * fbm(v * 0.8, 1.0, 3, seed) - 0.08 * joint - 0.7 * chip)[:, None]
        if broken:
            v[:, 2] = np.minimum(v[:, 2], top - 1.4 + 1.5 * noise(v[:, :2] * 0.8, 1.0, seed + 4) + 0.5 * noise(v[:, :2] * 2.6, 1.0, seed + 6))
        return v

    v, f = s.melt(1, 0.1, 3600 if not broken else 2600, wear)
    put(name, carved(v, f, STATUE, seed))


def drums(name, seed):
    """A column that fell: three drums in a row, no longer quite."""
    s = Solids()
    rnd = np.random.default_rng(seed)
    x = 0.0
    for i in range(3):
        L = rnd.uniform(1.9, 2.5)
        yaw = rnd.uniform(-0.22, 0.22)
        a = Vector((x, rnd.uniform(-0.35, 0.35), 0.72))
        s.cone(a, a + Vector((math.cos(yaw) * L, math.sin(yaw) * L, rnd.uniform(-0.12, 0.05))), 1.05, 1.03, 26)
        x += L + rnd.uniform(0.15, 0.7)
    for v in s.bm.verts:
        v.co.x -= x / 2

    def wear(v, n):
        return v + n * (0.05 * fbm(v * 0.9, 1.0, 3, seed) - 0.8 * np.clip(ridged(v * 0.45, 1.0, 3, seed) - 0.62, 0, 1))[:, None]

    v, f = s.melt(1, 0.12, 2000, wear)
    put(name, carved(v, f, STATUE, seed))


def teeth(name, seed, h, count):
    """Black rock driven up through the ground: leaning, faceted, sharp."""
    s = Solids()
    rnd = np.random.default_rng(seed)
    lean = rnd.uniform(-0.12, 0.12, 2) + np.array([0, -0.2])
    for i in range(count):
        a = rnd.uniform(0, math.tau)
        d = 0 if i == 0 else rnd.uniform(0.35, 1.0) * h * 0.24
        tall = h * (1 if i == 0 else rnd.uniform(0.3, 0.78) * (1.1 - d / h))
        r = tall * rnd.uniform(0.15, 0.21) + 0.5
        at = Vector((math.cos(a) * d, math.sin(a) * d * 0.7, -3))
        tip = at + Vector(((lean[0] + math.cos(a) * 0.16 * (i > 0)) * tall, (lean[1] + math.sin(a) * 0.1 * (i > 0)) * tall, tall + 3))
        mid = at.lerp(tip, 0.55) + Vector((rnd.uniform(-0.05, 0.05) * tall, rnd.uniform(-0.05, 0.05) * tall, 0))
        s.cone(at, mid, r, r * 0.66, 6, rnd.uniform(0, 1))
        s.cone(mid - (mid - at) * 0.02, tip, r * 0.67, 0.12, 5, rnd.uniform(0, 1))

    def wear(v, n):
        p = v / h * 9
        steps = np.floor(v[:, 2] * 0.55 + 1.2 * noise(p * 0.5, 1.0, seed)) % 2
        return v + n * (h * 0.012 * fbm(p, 1.0, 4, seed) - h * 0.02 * ridged(p * np.array([1.3, 1.3, 0.35]), 1.0, 3, seed + 3) + h * 0.006 * steps)[:, None]

    v, f = s.melt(1, h * 0.0125, 5200, wear)
    put(name, carved(v, f, BASALT, seed, wear=2.2))


def sun_ring():
    """The halo of the sun that died here: blackened, broken open at the top, sunk in the lip of the Court."""
    cove.IVORY = np.array(srgb(0x5A5052))
    cove.DARK = np.array(srgb(0x1A181B))
    cove.GOLD = np.array(srgb(0x8A5A2A))
    R = 19.0
    b, g = cove.halo_arc(R, math.radians(104), math.radians(104 + 311), 12, missing={6, 7, 13, 21, 22, 30}, bare={5, 14, 23, 24})
    lie = cove.rot("x", math.radians(5)) @ cove.rot("y", math.radians(-4))
    lie[2, 3] = R * 0.72
    put("court-ring", Soup().merge(b, lie))
    put("court-ring-glow", Soup().merge(g, lie), ember=True)


def preview(path):
    """All of it in a row, for a look before the game sees it."""
    x = 0
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 4
    lo = bpy.data.objects.new("sun", sun)
    lo.rotation_euler = (0.9, 0.25, 0.6)
    bpy.context.scene.collection.objects.link(lo)
    mat = bpy.data.materials.new("m")
    mat.use_nodes = True
    at = mat.node_tree.nodes.new("ShaderNodeAttribute")
    at.attribute_name = "Col"
    mat.node_tree.links.new(at.outputs[0], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    row = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("court-ring")]
    for o in row:
        w = o.dimensions.x
        x += w / 2 + 1.5
        o.location.x = x
        x += w / 2
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.data.materials.append(mat)
            if o.name.startswith("court-ring"):
                o.location = (x / 2, 40, 0)
    sc = bpy.context.scene
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.42, 0.55, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.lens = 50
    cam.location = (35, -34, 7)
    cam.rotation_euler = (math.radians(88), 0, -0.05)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1800, 800
    sc.view_settings.view_transform = "Standard"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    kit.fresh(kit.Mood())
    champion("court-knight-a", "crown", 4)
    champion("court-knight-b", "wings", 11)
    champion("court-knight-c", "crest", 23, headless=True, arm=False)
    column("court-column-a", 5, 11.5, False)
    column("court-column-b", 9, 6.5, True)
    drums("court-drums", 14)
    teeth("court-tooth-a", 3, 26, 6)
    teeth("court-tooth-b", 8, 17, 7)
    teeth("court-tooth-c", 17, 34, 5)
    sun_ring()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=ARGS[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("court", total, "triangles")
    if len(ARGS) > 1:
        preview(ARGS[1])


if __name__ == "__main__":
    main()
