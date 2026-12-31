"""Pictures of the harbour's pieces for the modeller's eye: `caldrath_harbour.py -- <raw.glb> <prefix>`.

Eevee, by day. Joints and slates that the game draws in its shader (masonry.ts) are only hinted at.
"""
import math

import bpy
from mathutils import Vector


def material(kind):
    mat = bpy.data.materials.new(kind or "m")
    mat.use_nodes = True
    mat.use_backface_culling = True
    t = mat.node_tree
    p = t.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = 0.85
    a = t.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "Col"
    col = a.outputs["Color"]
    if kind == "":
        # Courses on what has alpha 1, slates at 0.25, slabs at 0.75.
        geo = t.nodes.new("ShaderNodeNewGeometry")
        sep, nor = t.nodes.new("ShaderNodeSeparateXYZ"), t.nodes.new("ShaderNodeSeparateXYZ")
        t.links.new(geo.outputs["Position"], sep.inputs[0])
        t.links.new(geo.outputs["Normal"], nor.inputs[0])

        def m(op, x, y=0.0):
            n = t.nodes.new("ShaderNodeMath")
            n.operation = op
            for i, v in enumerate((x, y)):
                if isinstance(v, (int, float)):
                    n.inputs[i].default_value = v
                else:
                    t.links.new(v, n.inputs[i])
            return n.outputs[0]

        side = m("GREATER_THAN", m("ABSOLUTE", nor.outputs[0]), m("ABSOLUTE", nor.outputs[1]))
        flat = m("GREATER_THAN", m("ABSOLUTE", nor.outputs[2]), 0.72)
        u = m("ADD", m("MULTIPLY", sep.outputs[1], side), m("MULTIPLY", sep.outputs[0], m("SUBTRACT", 1.0, side)))
        v = m("ADD", m("MULTIPLY", sep.outputs[1], flat), m("MULTIPLY", sep.outputs[2], m("SUBTRACT", 1.0, flat)))
        for lo, hi, w, h, joint in ((0.88, 2.0, 0.98, 0.44, 0.6), (0.62, 0.88, 0.6, 0.42, 0.55), (0.12, 0.38, 0.5, 0.36, 0.6)):
            com = t.nodes.new("ShaderNodeCombineXYZ")
            t.links.new(u, com.inputs[0])
            t.links.new(v, com.inputs[1])
            b = t.nodes.new("ShaderNodeTexBrick")
            t.links.new(com.outputs[0], b.inputs["Vector"])
            for k, val in (("Scale", 1.0), ("Brick Width", w), ("Row Height", h), ("Mortar Size", 0.014), ("Color1", (0.84, 0.84, 0.84, 1)), ("Color2", (1.08, 1.05, 1.0, 1)), ("Mortar", (joint, joint, joint, 1))):
                b.inputs[k].default_value = val
            on = m("MULTIPLY", m("GREATER_THAN", a.outputs["Alpha"], lo), m("LESS_THAN", a.outputs["Alpha"], hi))
            mix = t.nodes.new("ShaderNodeMixRGB")
            mix.blend_type = "MULTIPLY"
            t.links.new(on, mix.inputs[0])
            t.links.new(col, mix.inputs[1])
            t.links.new(b.outputs["Color"], mix.inputs[2])
            col = mix.outputs[0]
    if kind == "glass":
        # A pane's colours are numbers (shopLight.ts): blue-grey stands for them, a lamp keeps its own.
        mix = t.nodes.new("ShaderNodeMixRGB")
        gt = t.nodes.new("ShaderNodeMath")
        gt.operation = "GREATER_THAN"
        gt.inputs[1].default_value = 0.2
        t.links.new(a.outputs["Alpha"], gt.inputs[0])
        t.links.new(gt.outputs[0], mix.inputs[0])
        t.links.new(col, mix.inputs[1])
        mix.inputs[2].default_value = (0.05, 0.08, 0.13, 1)
        col = mix.outputs[0]
        t.links.new(col, p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 0.8
    t.links.new(col, p.inputs["Base Color"])
    return mat


def stage(sun=(0.85, 0.15, -0.6), sea=None):
    sc = bpy.context.scene
    for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)
    l = bpy.data.lights.new("sun", "SUN")
    l.energy, l.color, l.angle = 3.6, (1, 0.94, 0.84), 0.02
    lo = bpy.data.objects.new("sun", l)
    lo.rotation_euler = sun
    sc.collection.objects.link(lo)
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.42, 0.56, 0.8, 1), 0.85
    mats = {k: material(k) for k in ("", "glass")}
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.data.materials:
            o.data.materials.append(mats["glass" if o.name.endswith("-glass") else ""])
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.clip_end = 2000
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 88
    if sea is not None:
        water((0.02, 0.16, 0.2, 1), sea)
    return cam


def water(col, z, name="sea", size=400):
    me = bpy.data.meshes.new(name)
    k = size
    me.from_pydata([(-k, -k, z), (k, -k, z), (k, k, z), (-k, k, z)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = col
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.35
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def shot(cam, path, eye, to, lens=32, size=(1100, 800), show=None, ground=None, sea=None):
    """`show`: names of the pieces to be seen (with their glass, warm stone and so on)."""
    sc = bpy.context.scene
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        if o.name in ("sea", "ground"):
            level = sea if o.name == "sea" else ground
            o.hide_render = level is None
            if level is not None:
                o.location.z = level
            continue
        if show is not None:
            stem = o.name
            for tail in ("-glass", "-warm", "-bloom"):
                stem = stem.removesuffix(tail)
            o.hide_render = stem not in show or o.name.endswith("-bloom")
    cam.location = eye
    cam.rotation_euler = (Vector(to) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
