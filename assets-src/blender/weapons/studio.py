"""Review renders of the weapons: an unlit anime shader (two-tone light, banded metal, rim, ink line). Never shipped."""
import math

import bpy
from mathutils import Euler, Matrix, Vector


def _toon(material):
    tree = material.node_tree
    nodes, links = tree.nodes, tree.links
    base = tuple(next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value)
    nodes.clear()

    def node(kind, **values):
        n = nodes.new(kind)
        for k, v in values.items():
            setattr(n, k, v)
        return n

    def math_(op, a, b):
        n = node("ShaderNodeMath", operation=op)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                links.new(v, n.inputs[i])
        return n.outputs[0]

    def dot(vector, d):
        n = node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        links.new(vector, n.inputs[0])
        n.inputs[1].default_value = Vector(d).normalized()
        return n.outputs["Value"]

    def ramp(value, stops):
        n = node("ShaderNodeValToRGB")
        links.new(value, n.inputs[0])
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for el, (pos, col) in zip(e, stops):
            el.position, el.color = pos, col if len(col) == 4 else (*col, 1)
        return n.outputs[0]

    out = node("ShaderNodeOutputMaterial")
    emit = node("ShaderNodeEmission")
    geo = node("ShaderNodeNewGeometry")
    view = node("ShaderNodeVectorTransform", vector_type="NORMAL", convert_from="WORLD", convert_to="CAMERA")
    links.new(geo.outputs["Normal"], view.inputs[0])
    n = view.outputs[0]
    b = Vector(base[:3])
    if material.name == "glow":
        facing = math_("MULTIPLY_ADD", dot(n, (0.3, 0.5, -0.8)), 0.5)
        facing.node.inputs[2].default_value = 0.5
        hot = Vector(max(c, 0.02) ** 0.5 for c in b)
        colour = ramp(facing, [(0.0, b * 0.7), (0.7, b), (1.0, hot)])
    else:
        # Camera space: +X right, +Y up, -Z toward the viewer (Blender's transform keeps +Z forward).
        light = math_("MULTIPLY_ADD", dot(n, (-0.45, 0.7, -0.55)), 0.5)
        light.node.inputs[2].default_value = 0.5
        cool = Vector((b.x * 0.42, b.y * 0.45, b.z * 0.56))
        if material.name in ("steel", "gold", "dark"):
            hot = b.lerp(Vector((1, 0.97, 0.88)), {"steel": 0.95, "gold": 0.45, "dark": 0.1}[material.name])
            # A viewer-facing flat sits near 0.77: bands close round it tell a blade's facets apart.
            colour = ramp(light, [(0.0, cool * 0.7), (0.42, cool), (0.50, b * 0.62), (0.66, b * 0.68), (0.70, b * 0.86), (0.80, b * 0.92), (0.835, b), (0.87, hot), (1.0, hot)])
        else:
            colour = ramp(light, [(0.0, cool), (0.40, cool * 1.15), (0.48, b * 0.93), (1.0, b)])
    links.new(colour, emit.inputs[0])
    links.new(emit.outputs[0], out.inputs[0])


def _ink():
    m = bpy.data.materials.new("ink")
    m.use_nodes = True
    m.use_backface_culling = True
    m.node_tree.nodes.clear()
    e = m.node_tree.nodes.new("ShaderNodeEmission")
    e.inputs[0].default_value = (0.02, 0.018, 0.025, 1)
    o = m.node_tree.nodes.new("ShaderNodeOutputMaterial")
    m.node_tree.links.new(e.outputs[0], o.inputs[0])
    return m


def shoot(weapon, path, view):
    """`view`: yaw and roll of the weapon (degrees) and [(suffix, centre y, height, size)] shots."""
    scene = bpy.context.scene
    for m in weapon.materials.values():
        _toon(m)
    ink = _ink()
    turn = (Matrix.Rotation(math.radians(view.get("roll", 0)), 4, "Y")
            @ Matrix.Rotation(math.radians(view.get("pitch", 0)), 4, "X")
            @ Matrix.Rotation(math.radians(view.get("yaw", 25)), 4, "Z"))
    outlines = []
    for obj in weapon.objects:
        obj.matrix_world = turn
        if obj.name.endswith("string"):
            continue
        obj.data.materials.append(ink)
        mod = obj.modifiers.new("ink", "SOLIDIFY")
        mod.offset, mod.use_flip_normals, mod.use_rim = 1, True, False
        mod.material_offset = len(obj.data.materials)
        outlines.append(mod)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.58, 0.59, 0.61, 1)
    scene.world = world
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam_obj = bpy.data.objects.new("cam", cam)
    cam_obj.rotation_euler = Euler((math.pi / 2, 0, 0))
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    for suffix, centre, height, (w, h) in view["shots"]:
        c = turn @ Vector((centre[0], -centre[2] if len(centre) > 2 else 0, centre[1]))
        cam_obj.location = c + Vector((0, -6, 0))
        cam.ortho_scale = height * max(1, w / h)
        for mod in outlines:
            mod.thickness = height * 0.0013
        scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.render.filepath = f"{path}{suffix}.png"
        bpy.ops.render.render(write_still=True)
