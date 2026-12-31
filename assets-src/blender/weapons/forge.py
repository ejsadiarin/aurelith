"""Shared tools for AURELITH's anime weapons (`build.py` holds the nine designs).

Everything is authored in the game's own weapon frame (`Gear.ts`): metres, +Y
along the blade, the right hand's grip at the origin, flat in XY, -X the
knuckle side where a lone edge goes. `Weapon.emit` turns that into Blender
space (Z up) and the glTF exporter turns it back.

A weapon is many small closed parts joined into one mesh per node:
  body    everything that is rigid
  float   the pieces that hover (the stage may bob or spin this node)
  string  the bow's string (hide it where the game draws its own)
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

TAU = math.tau
MATERIALS = ("steel", "dark", "gold", "ivory", "grip", "accent", "glow")
BASE = {"steel": 0xDDE5EC, "dark": 0x33373F, "gold": 0xE6C27C, "ivory": 0xF6F0E2}


def srgb(hex_value):
    """An sRGB hex colour as linear floats."""
    out = []
    for s in (16, 8, 0):
        c = ((hex_value >> s) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def lerp(a, b, t):
    return a + (b - a) * t


def curve(points, n=6):
    """A smooth line through 2D or 3D points, `n` steps per span; end a point with 'c' to make it a corner."""
    pts = [Vector([c for c in p if c != "c"]) for p in points]
    corner = [i in (0, len(points) - 1) or p[-1] == "c" for i, p in enumerate(points)]
    out = [pts[0]]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        span = (b - a).length
        # Tangents scaled to the span: no loops where spans differ in length.
        ta = (b - a) if corner[i] else (b - pts[i - 1]).normalized() * span
        tb = (b - a) if corner[i + 1] else (pts[i + 2] - a).normalized() * span
        for k in range(1, n + 1):
            t = k / n
            h = (2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t, -2 * t**3 + 3 * t**2, t**3 - t**2)
            out.append(a * h[0] + ta * h[1] + b * h[2] + tb * h[3])
    return out


def ramp(stops, t):
    """Piecewise linear lookup in [(t, value), ...]."""
    if t <= stops[0][0]:
        return stops[0][1]
    for (a, va), (b, vb) in zip(stops, stops[1:]):
        if t <= b:
            return lerp(va, vb, (t - a) / (b - a))
    return stops[-1][1]


# Cross-sections for `loft`: (share of the width, metres added, share of the thickness, material of
# the strip that starts here). Share 0 is line A, 1 is line B.
def edge_both(edge=0.3, fuller=0.0, core="dark", body="steel", bevel="steel"):
    """Two sharp edges, a flat with an optional sunk fuller."""
    if not fuller:
        return [(0, 0, 0, bevel), (edge, 0, 0.8, body), (0.5, 0, 1, body), (1 - edge, 0, 0.8, bevel), (1, 0, 0, None)]
    f = fuller / 2
    return [(0, 0, 0, bevel), (edge, 0, 0.92, body), (0.5 - f, 0, 1, body), (0.5 - f * 0.72, 0, 0.5, core),
            (0.5 + f * 0.72, 0, 0.5, body), (0.5 + f, 0, 1, body), (1 - edge, 0, 0.92, bevel), (1, 0, 0, None)]


def edge_one(edge=0.4, body="steel", back="steel", bevel="steel"):
    """One sharp edge on A, a chamfered back on B."""
    return [(0, 0, 0, bevel), (edge, 0, 0.8, body), (0.86, 0, 1, back), (1, 0, 0.45, None)]


def slab(chamfer=0.18, body="gold", rim=None):
    """A chamfered plate: no sharp edge."""
    rim = rim or body
    return [(0, 0, 0.35, rim), (chamfer, 0, 1, body), (1 - chamfer, 0, 1, rim), (1, 0, 0.35, None)]


def ridge(body="gold", side=None):
    """A diamond section: two facets meeting in a ridge."""
    return [(0, 0, 0.12, side or body), (0.5, 0, 1, body), (1, 0, 0.12, None)]


class Weapon:
    def __init__(self, name, grip, accent, glow, strength=3.0, steel=BASE["steel"]):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.name = name
        self.frame = Matrix.Identity(4)
        self.node = "body"
        self.parts = []
        self.materials = {}
        for key, color in {**BASE, "steel": steel, "grip": grip, "accent": accent, "glow": glow}.items():
            m = bpy.data.materials.new(key)
            m.use_nodes = True
            bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            rgba = srgb(color) + [1]
            m.diffuse_color = rgba
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Metallic"].default_value = {"steel": 0.55, "gold": 0.55, "dark": 0.35}.get(key, 0)
            bsdf.inputs["Roughness"].default_value = {"steel": 0.28, "gold": 0.34, "dark": 0.45, "grip": 0.8, "accent": 0.6}.get(key, 0.4)
            if key == "glow":
                bsdf.inputs["Emission Color"].default_value = rgba
                bsdf.inputs["Emission Strength"].default_value = strength
            self.materials[key] = m

    # -- raw parts -------------------------------------------------------

    def emit(self, verts, faces, mats, angle=32, flat=False, at=None):
        """One closed part. `mats`: a name, or one per face. `angle`: edges sharper than this stay sharp."""
        m = self.frame @ at if at else self.frame
        points = []
        for v in verts:
            p = m @ Vector(v)
            points.append((p.x, -p.z, p.y))
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(points, [], faces)
        names = [mats] * len(faces) if isinstance(mats, str) else mats
        for key in MATERIALS:
            mesh.materials.append(self.materials[key])
        for poly, key in zip(mesh.polygons, names):
            poly.material_index = MATERIALS.index(key)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.validate()
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=0.01 if flat else math.radians(angle))
        obj = bpy.data.objects.new(self.name, mesh)
        obj["node"] = self.node
        bpy.context.scene.collection.objects.link(obj)
        self.parts.append(obj)
        return obj

    def rings(self, rings, mats, closed=False, **kw):
        """Skin equal rings of points into a closed solid. `mats` names each strip round the ring."""
        n, count = len(rings[0]), len(rings)
        verts = [v for ring in rings for v in ring]
        faces, names = [], []
        for i in range(count if closed else count - 1):
            j = (i + 1) % count
            for k in range(n):
                l = (k + 1) % n
                faces.append((i * n + k, i * n + l, j * n + l, j * n + k))
                names.append(mats if isinstance(mats, str) else mats[i][k] if isinstance(mats[0], (list, tuple)) else mats[k])
        if not closed:
            cap = names[0]
            faces += [tuple(range(n)), tuple(range((count - 1) * n, count * n))]
            names += [cap, names[-1]]
        return self.emit(verts, faces, names, **kw)

    # -- forged parts ----------------------------------------------------

    def loft(self, a, b, thick, section, z=0.0, **kw):
        """A blade or plate between lines A and B (equal counts). `thick`: half thickness, or [(t, half)]."""
        assert len(a) == len(b), (len(a), len(b))
        rings = []
        for i, (p, q) in enumerate(zip(a, b)):
            t = i / (len(a) - 1)
            h = thick if isinstance(thick, (int, float)) else ramp(thick, t)
            dz = z if isinstance(z, (int, float)) else ramp(z, t)
            p, q = Vector((p[0], p[1])), Vector((q[0], q[1]))
            front = [((p + (q - p) * u), s * h) for u, _, s, _ in section]
            rings.append([(v.x, v.y, dz + s) for v, s in front] + [(v.x, v.y, dz - s) for v, s in reversed(front)])
        strips = [m for *_, m in section[:-1]]
        around = strips + [section[-2][3]] + strips[::-1] + [section[0][3]]
        kw.setdefault("angle", 9)  # Bevels are shallow: every facet line of a blade stays crisp.
        return self.rings(rings, around, **kw)

    def plate(self, outline, half, bevel, mat, holes=(), z=0.0, resolution=0, **kw):
        """A flat plate of any outline (with holes), its rim bevelled."""
        data = bpy.data.curves.new("plate", "CURVE")
        data.dimensions, data.fill_mode = "2D", "BOTH"
        data.extrude, data.bevel_depth, data.offset = max(0.0, half - bevel), bevel, -bevel
        data.bevel_resolution = resolution
        for loop in (outline, *holes):
            s = data.splines.new("POLY")
            s.points.add(len(loop) - 1)
            for p, q in zip(s.points, loop):
                p.co = (q[0], q[1], 0, 1)
            s.use_cyclic_u = True
        obj = bpy.data.objects.new("plate", data)
        bpy.context.scene.collection.objects.link(obj)
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        verts = [(v.co.x, v.co.y, v.co.z + z) for v in mesh.vertices]
        faces = [tuple(p.vertices) for p in mesh.polygons]
        bpy.data.objects.remove(obj)
        return self.emit(verts, faces, mat, **kw)

    def lathe(self, profile, segs=18, mat="gold", sx=1.0, sz=1.0, flute=0.0, phase=0.0, **kw):
        """Turned round Y: [(radius, y[, material of the band that starts here])]. `flute` pulls every other corner in."""
        rings, names = [], []
        for p in profile:
            ring = []
            for k in range(segs):
                an = (k + phase) / segs * TAU
                r = p[0] * (1 - flute * (k % 2))
                ring.append((math.cos(an) * r * sx, p[1], math.sin(an) * r * sz))
            rings.append(ring)
            names.append([p[2] if len(p) > 2 else mat] * segs)
        return self.rings(rings, names, **kw)

    def sweep(self, path, section, mat, normals=None, closed=False, scale=None, **kw):
        """A section [(across, out)] carried along a 3D path. `normals`: the 'out' direction, one or per point."""
        pts = [Vector(p) if len(p) == 3 else Vector((p[0], p[1], 0)) for p in path]
        rings, n = [], len(pts)
        for i, p in enumerate(pts):
            ahead = pts[(i + 1) % n] if closed or i < n - 1 else p
            behind = pts[i - 1] if closed or i > 0 else p
            tangent = (ahead - behind).normalized()
            out = Vector((0, 0, 1)) if normals is None else Vector(normals[i] if isinstance(normals, list) else normals)
            side = tangent.cross(out)
            side = side.normalized() if side.length > 1e-5 else Vector((1, 0, 0))
            out = side.cross(tangent).normalized()
            s = 1 if scale is None else ramp(scale, i / (n - 1))
            rings.append([tuple(p + side * (u * s) + out * (v * s)) for u, v in section])
        return self.rings(rings, mat, closed=closed, **kw)

    def ring(self, radius, section, mat, centre=(0, 0, 0), axis="z", start=0.0, end=TAU, steps=32, scale=None, squash=1.0, **kw):
        """A hoop or an arc. The section is (along the axis, outward)."""
        full = end - start >= TAU - 1e-6
        path, out = [], []
        for i in range(steps if full else steps + 1):
            an = start + (end - start) * i / steps
            c, s = math.cos(an), math.sin(an)
            d = {"z": (c, s * squash, 0), "y": (c, 0, s * squash), "x": (0, c, s * squash)}[axis]
            out.append(d)
            path.append(tuple(o + v * radius for o, v in zip(centre, d)))
        return self.sweep(path, section, mat, normals=out, closed=full, scale=scale, **kw)

    def gem(self, at, radius, up, down=None, sides=6, mat="glow", squash=1.0, tilt=0.0, girdle=0.0, turn=0.0):
        """A cut crystal: a point each way from a faceted waist."""
        down = up if down is None else down
        m = Matrix.Translation(at) @ Matrix.Rotation(tilt, 4, "Z") @ Matrix.Rotation(turn, 4, "Y") @ Matrix.Diagonal((1, 1, squash, 1))
        profile = [(0.0, -down), (radius, -girdle), (radius, girdle), (0.0, up)] if girdle else [(0.0, -down), (radius, 0), (0.0, up)]
        return self.lathe(profile, sides, mat, flat=True, at=m, phase=0.5 if sides % 2 == 0 else 0)

    def stud(self, at, radius, tall, z, rise, sides=8, rim=1.28, mat="glow", bezel="gold"):
        """A cut stone in a bezel on both faces. `z`: the face it sits on; `tall`: its half height."""
        for face in (1, -1):
            m = Matrix.Translation(at) @ Matrix.Diagonal((1, tall / radius, 1, 1)) @ Matrix.Rotation(face * math.pi / 2, 4, "X")
            low = z - rise
            if bezel:
                b = radius * rim
                self.lathe([(b, low), (b, z + rise * 0.15), (radius * 1.04, z + rise * 0.45)], sides, bezel, at=m, angle=20)
            self.lathe([(radius, z), (radius, z + rise * 0.4), (radius * 0.5, z + rise)], sides, mat, at=m, flat=True)

    def star(self, at, long, wide, waist, half, mat, points=4, z=0.0, turn=0.0):
        """A pillow-cut star: every point has a ridge."""
        n = points * 2
        rim = []
        for k in range(n):
            an = k / n * TAU + math.pi / 2 + turn
            r = waist if k % 2 else (long if k % 4 == 0 or points != 4 else wide)
            rim.append((at[0] + math.cos(an) * r, at[1] + math.sin(an) * r, at[2] + z))
        verts = rim + [(at[0], at[1], at[2] + z + half), (at[0], at[1], at[2] + z - half)]
        faces = [(k, (k + 1) % n, n) for k in range(n)] + [((k + 1) % n, k, n + 1) for k in range(n)]
        return self.emit(verts, faces, mat, flat=True)

    def wrap(self, y0, y1, radius, turns, mat, width=0.007, height=0.0022, sx=1.0, sz=1.0, cross=True, steps=9):
        """Cord bound round a grip; crossed like a katana's, or one spiral."""
        w, h = width / 2, height
        for hand in ((1, -1) if cross else (1,)):
            path, out = [], []
            for i in range(int(turns * steps) + 1):
                t = i / int(turns * steps)
                an = hand * t * turns * TAU
                r = radius(t) if callable(radius) else radius
                d = Vector((math.cos(an) * sx, 0, math.sin(an) * sz))
                path.append(d * r + Vector((0, lerp(y0, y1, t), 0)))
                out.append(tuple(d))
            self.sweep(path, [(-w, -h), (w, -h), (w * 0.7, h), (-w * 0.7, h)], mat, normals=out)

    def tassel(self, at, length, radius, mat, direction=(0, -1, 0), knot="gold", segs=18):
        """A bound tassel: cap, neck, and a flared skirt of strands with a ragged hem."""
        m = Matrix.Translation(at) @ Vector((0, -1, 0)).rotation_difference(Vector(direction)).to_matrix().to_4x4()
        r, l = radius, length
        self.lathe([(0, 0), (r * 0.5, -r * 0.2), (r * 0.72, -r * 0.8), (r * 0.5, -r * 1.4), (r * 0.62, -r * 1.7), (r * 0.42, -r * 2.0)], 12, knot, at=m)
        rings = []
        for k, (rad, y) in enumerate([(0.36, -r * 1.8), (0.85, -r * 2.7), (0.8, -l * 0.5), (1.05, -l * 0.78), (1.2, -l), (0.0, -l * 0.8)]):
            ring = []
            for i in range(segs):
                an = i / segs * TAU
                deep = i % 2
                rr = r * rad * (1 - (0.3 * deep if k else 0))
                yy = y + (l * (0.13 * deep + 0.05 * (i % 4 == 2)) if k == 4 else 0)
                ring.append((math.cos(an) * rr, yy, math.sin(an) * rr))
            rings.append(ring)
        self.rings(rings, mat, angle=25, at=m)

    def ribbon(self, path, width, mat, half=0.0011, taper=((0, 0.5), (0.25, 1), (0.85, 0.8), (1, 0.02)), normals=None):
        w = width / 2
        return self.sweep(path, [(-w, -half), (w, -half), (w, half), (-w, half)], mat, normals=normals, scale=None if taper is None else list(taper))

    def inlay(self, part, lines, width=0.0035, mat="glow", rise=0.0007, sides=(1, -1), step=0.02, taper=False):
        """Lines engraved over a part's faces (both by default), laid on its real surface."""
        mesh = part.data
        tree = BVHTree.FromPolygons([v.co[:] for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons])
        back = self.frame.inverted()
        for line in lines:
            pts = []
            for p, q in zip(line, line[1:]):
                p, q = Vector((p[0], p[1])), Vector((q[0], q[1]))
                n = max(1, math.ceil((q - p).length / step))
                pts += [p + (q - p) * (k / n) for k in range(n)]
            pts.append(Vector((line[-1][0], line[-1][1])))
            for face in sides:
                rings = []
                for i, p in enumerate(pts):
                    before, after = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
                    d1 = (p - before).normalized() if i else (after - p).normalized()
                    d2 = (after - p).normalized() if i < len(pts) - 1 else d1
                    d = (d1 + d2).normalized() if (d1 + d2).length > 1e-4 else d1
                    miter = 1 / max(0.5, d.dot(d1))
                    side = Vector((-d.y, d.x)) * (width / 2 * miter)
                    if taper:
                        side *= max(0.05, math.sin(math.pi * lerp(0.08, 0.92, i / (len(pts) - 1))))
                    ring = []
                    for off, lift in ((-1, 0), (0, 1), (1, 0)):
                        s = p + side * off
                        ring.append((s.x, s.y, self._hit(tree, back, s, face) + face * (rise * (lift + 0.35))))
                    # A sunk keel closes the strip.
                    ring.append((p.x, p.y, ring[1][2] - face * rise * 3))
                    rings.append(ring)
                self.rings(rings, mat)

    def _hit(self, tree, back, p, face):
        a = self.frame @ Vector((p.x, p.y, face * 0.3))
        d = self.frame.to_3x3() @ Vector((0, 0, -face))
        hit = tree.ray_cast(Vector((a.x, -a.z, a.y)), Vector((d.x, -d.z, d.y)))[0]
        if hit is None:
            return 0.0
        return (back @ Vector((hit.x, hit.z, -hit.y))).z

    def mirror(self, *points):
        return [[(-p[0], *p[1:]) for p in line] for line in points]

    # -- output ----------------------------------------------------------

    def finish(self, path):
        """Join the parts per node, drop unused material slots, write the GLB."""
        nodes = {}
        for obj in self.parts:
            nodes.setdefault(obj["node"], []).append(obj)
        self.objects = []
        for key, group in nodes.items():
            for obj in bpy.context.selected_objects:
                obj.select_set(False)
            for obj in group:
                obj.select_set(True)
            bpy.context.view_layer.objects.active = group[0]
            if len(group) > 1:
                bpy.ops.object.join()
            joined = bpy.context.view_layer.objects.active
            joined.name = joined.data.name = self.name if key == "body" else f"{self.name}-{key}"
            del joined["node"]
            bpy.ops.object.material_slot_remove_unused()
            self.objects.append(joined)
        for obj in self.objects:
            obj.select_set(True)
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                                  export_texcoords=False, export_extras=False, export_animations=False)
        return sum(len(o.data.polygons) for o in self.objects)
