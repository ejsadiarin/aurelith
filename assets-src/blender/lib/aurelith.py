"""Shared helpers for AURELITH's headless Blender scripts.

A model here is a set of *closed* parts, one Blender object each: the game
slices, shatters and collapses props part by part (`src/destruction/`), so an
open or non-manifold part would tear. Colour lives in one linear, per-face
colour attribute ("Color"); there are no textures and no exported normals
(the world material is flat-shaded). The GLB is one mesh: `_PART` numbers each
vertex's part and the node's `solid` extra lists the parts that collide.
`src/world/props/PropKit.ts` splits it again.

Author in Blender space: metres, Z up, the prop's base at z = 0, its front
facing -Y. The glTF exporter turns that into three.js space (Y up, front +Z).
"""
import argparse
import math
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

# Hex values from src/world/palette.ts (PAL). Keep in step with it.
PAL = {
    "bark": 0x7A5A40,
    "barkLight": 0xB68A5B,
    "barkDeep": 0x503C2F,
    "plank": 0xC19A68,
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(hex_value):
    """An sRGB hex colour as linear floats (what three.js and glTF store)."""
    return [srgb_to_linear(((hex_value >> s) & 255) / 255) for s in (16, 8, 0)]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--preview")
    return ap.parse_args(argv)


class Model:
    """Collects closed, face-coloured parts and exports them as one GLB."""

    def __init__(self, name, seed=1):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.name = name
        self.rng = random.Random(seed)
        self.parts = []
        self.material = bpy.data.materials.new("vertex-colour")
        self.material.use_nodes = True
        nodes = self.material.node_tree.nodes
        bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Roughness"].default_value = 0.91
        attr = nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Color"
        self.material.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])

    def add(self, name, verts, faces, color, at=(0, 0, 0), rot=(0, 0, 0), solid=False,
            variation=0.1, wobble=0.0, ground_shade=0.0):
        """One closed part.

        solid: also a collision hull. variation: brightness jitter per part and
        face. wobble: hand-cut corner jitter (m). ground_shade: darken toward
        z = 0 by this fraction (over the first 0.5 m).
        """
        world = Matrix.LocRotScale(Vector(at), Euler(rot), None)
        jitter = lambda: self.rng.uniform(-wobble, wobble)
        points = [world @ Vector((x + jitter(), y + jitter(), z + jitter())) for x, y, z in verts]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points, [], faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        if any(not e.is_manifold for e in bm.edges):
            raise ValueError(f"{self.name}/{name} is not closed: the slicer needs watertight parts")
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()

        base = rgb(color)
        part_shade = 1 + self.rng.uniform(-variation, variation)
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        for poly in mesh.polygons:
            # Both triangles of a flat quad share a normal: key the jitter on it.
            n = poly.normal
            face_rng = random.Random(f"{name}{n.x:.2f}{n.y:.2f}{n.z:.2f}")
            shade = part_shade * (1 + face_rng.uniform(-variation, variation) * 0.35)
            shade *= 1 + 0.1 * max(0.0, n.z)
            shade *= 1 - ground_shade * max(0.0, 1 - poly.center.z / 0.5)
            for i in poly.loop_indices:
                layer.data[i].color = [min(1.0, c * shade) for c in base] + [1.0]
        mesh.materials.append(self.material)
        obj = bpy.data.objects.new(name, mesh)
        if solid:
            obj["solid"] = 1
        bpy.context.scene.collection.objects.link(obj)
        self.parts.append(obj)
        return obj

    def box(self, name, size, color, **kw):
        x, y, z = (s / 2 for s in size)
        verts = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        return self.add(name, verts, faces, color, **kw)

    def extrude(self, name, outline, height, color, **kw):
        """A convex XY outline extruded along Z, centred on z = 0."""
        n = len(outline)
        h = height / 2
        verts = [(x, y, -h) for x, y in outline] + [(x, y, h) for x, y in outline]
        faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
        faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        return self.add(name, verts, faces, color, **kw)

    @property
    def triangles(self):
        return sum(len(o.data.polygons) for o in self.parts)

    def _joined(self):
        """All parts as one mesh with a `_PART` id per vertex (34 meshes would be mostly JSON)."""
        verts, faces, ids, colors = [], [], [], []
        for index, obj in enumerate(self.parts):
            mesh = obj.data
            offset = len(verts)
            verts += [v.co[:] for v in mesh.vertices]
            ids += [float(index)] * len(mesh.vertices)
            faces += [tuple(i + offset for i in poly.vertices) for poly in mesh.polygons]
            colors += [c.color[:] for c in mesh.color_attributes["Color"].data]
        joined = bpy.data.meshes.new(self.name)
        joined.from_pydata(verts, [], faces)
        joined.attributes.new("_PART", "FLOAT", "POINT").data.foreach_set("value", ids)
        layer = joined.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        for corner, color in zip(layer.data, colors):
            corner.color = color
        joined.materials.append(self.material)
        obj = bpy.data.objects.new(self.name, joined)
        obj["solid"] = [i for i, part in enumerate(self.parts) if part.get("solid")]
        return obj

    def export(self, path):
        joined = self._joined()
        bpy.context.scene.collection.objects.link(joined)
        bpy.ops.object.select_all(action="DESELECT")
        joined.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=path,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_normals=False,
            export_texcoords=False,
            export_materials="EXPORT",
            export_vertex_color="ACTIVE",
            export_all_vertex_colors=False,
            export_attributes=True,
            export_animations=False,
            export_extras=True,
        )
        bpy.data.objects.remove(joined)
        print(f"blender: {self.name} · {len(self.parts)} parts · {self.triangles} triangles -> {path}")

    def preview(self, path, size=900):
        """A three-quarter golden-hour render for review (never shipped)."""
        scene = bpy.context.scene
        corners = [Vector(v.co) for o in self.parts for v in o.data.vertices]
        lo = Vector(min(c[i] for c in corners) for i in range(3))
        hi = Vector(max(c[i] for c in corners) for i in range(3))
        centre, radius = (lo + hi) / 2, (hi - lo).length / 2

        ground = bpy.data.meshes.new("ground")
        r = radius * 40
        ground.from_pydata([(-r, -r, 0), (r, -r, 0), (r, r, 0), (-r, r, 0)], [], [(0, 1, 2, 3)])
        grass = bpy.data.materials.new("ground")
        grass.use_nodes = True
        bsdf = next(n for n in grass.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = rgb(0x8FAE62) + [1]
        bsdf.inputs["Roughness"].default_value = 1
        ground.materials.append(grass)
        scene.collection.objects.link(bpy.data.objects.new("ground", ground))

        sun = bpy.data.lights.new("sun", "SUN")
        sun.energy, sun.color, sun.angle = 3.6, (1.0, 0.86, 0.66), 0.03
        sun_obj = bpy.data.objects.new("sun", sun)
        sun_obj.rotation_euler = Euler((math.radians(52), 0, math.radians(-38)))
        scene.collection.objects.link(sun_obj)
        world = bpy.data.worlds.new("sky")
        world.use_nodes = True
        background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
        background.inputs[0].default_value = (0.55, 0.68, 0.85, 1)
        background.inputs[1].default_value = 0.6
        scene.world = world

        cam = bpy.data.cameras.new("cam")
        cam.lens = 60
        cam_obj = bpy.data.objects.new("cam", cam)
        direction = Vector((0.62, -1.0, 0.62)).normalized()
        cam_obj.location = centre + direction * radius * 4.6
        cam_obj.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(cam_obj)
        scene.camera = cam_obj

        scene.render.resolution_x = scene.render.resolution_y = size
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print(f"blender: preview -> {path}")
