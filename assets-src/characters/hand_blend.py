"""Blender's side of hand.py: blender -b -P hand_blend.py -- make <body.npz> <who.blend> | blender -b <who.blend> -P hand_blend.py -- take <body.npz> <who.hand.npz>"""
import os
import sys

import bpy
import numpy as np

mode, body, out = sys.argv[sys.argv.index("--") + 1 :]
b = np.load(body)
there = lambda v: np.stack([-v[:, 0], v[:, 2], v[:, 1]], 1)  # the game's y is up; in Blender the hero looks along -y
back = there  # it is its own way back


def make():
    if os.path.exists(out):
        sys.exit(f"{out} is there already and holds your work: rename it first")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new("Body")
    me.from_pydata(there(b["v"]).tolist(), [], b["f"].tolist())
    assert len(me.polygons) == len(b["f"])
    uv = b["uv"].reshape(-1, 2).copy()
    uv[:, 1] = 1 - uv[:, 1]
    me.uv_layers.new(name="UV").data.foreach_set("uv", uv.astype(np.float32).ravel())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    ob = bpy.data.objects.new("Body", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    img = bpy.data.images.new("Paint", 2048, 2048, alpha=True)
    img.generated_color = (1, 1, 1, 0)
    img.pixels.foreach_set(np.zeros(2048 * 2048 * 4, np.float32))
    img.pack()
    mat = bpy.data.materials.new("Skin")
    mat.use_nodes = True
    t, link = mat.node_tree, mat.node_tree.links.new
    shade = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    shade.inputs["Roughness"].default_value = 0.8
    pic, mix = t.nodes.new("ShaderNodeTexImage"), t.nodes.new("ShaderNodeMixRGB")
    pic.image = img
    mix.inputs[1].default_value = (0.84, 0.67, 0.6, 1)
    link(pic.outputs["Alpha"], mix.inputs[0]); link(pic.outputs["Color"], mix.inputs[2]); link(mix.outputs[0], shade.inputs["Base Color"])
    t.nodes.active = pic
    me.materials.append(mat)
    bpy.ops.wm.save_as_mainfile(filepath=out)


def pixels(img):
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return np.clip(px.reshape(h, w, 4)[::-1] * 255, 0, 255).astype(np.uint8)


def take():
    ob = bpy.data.objects.get("Body")
    if ob is None:
        sys.exit("there is no object called Body in this file")
    me = ob.data
    if len(me.vertices) != len(b["v"]):
        sys.exit(f"Body has {len(me.vertices)} points and needs its own {len(b['v'])}: no Remesh, Dyntopo, Decimate, or adding and deleting points on it (a garment may have any)")
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3) @ np.array(ob.matrix_world)[:3, :3].T + np.array(ob.matrix_world)[:3, 3]
    move = back(v) - b["v"]
    move[np.abs(move).max(1) < 2e-6] = 0
    have = dict(move=move, paint=pixels(bpy.data.images["Paint"]) if "Paint" in bpy.data.images else np.zeros((4, 4, 4), np.uint8))
    k, deps = 0, bpy.context.evaluated_depsgraph_get()
    for g in bpy.context.scene.objects:
        if g.type != "MESH" or g is ob or g.hide_render:
            continue
        me = g.evaluated_get(deps).to_mesh()
        me.calc_loop_triangles()
        tri = np.array([t.loops for t in me.loop_triangles])
        if not len(tri):
            continue
        at = np.array([me.vertices[l.vertex_index].co for l in me.loops])
        m = np.array(g.matrix_world)
        n = np.array([c.vector for c in me.corner_normals]) @ np.linalg.inv(m[:3, :3])
        uv = np.zeros((len(at), 2)) + 0.5
        if me.uv_layers:
            uv = np.array([q.uv for q in me.uv_layers.active.data])
            uv[:, 1] = 1 - uv[:, 1]
        img, mat = None, g.active_material
        colour = mat.diffuse_color if mat else (0.6, 0.6, 0.6, 1)
        for node in mat.node_tree.nodes if mat and mat.node_tree else ():
            if node.type == "TEX_IMAGE" and node.image:
                img = pixels(node.image)
            elif node.type == "BSDF_PRINCIPLED":
                colour = node.inputs["Base Color"].default_value
        if img is None:  # one plain colour, as the screen shows it
            c = np.array(colour[:3])
            c = np.where(c < 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)
            img, uv = np.full((64, 64, 4), 255, np.uint8), uv * 0 + 0.5
            img[..., :3] = np.round(c * 255)
            uv[tri[:, 1]] += [0.2, 0]; uv[tri[:, 2]] += [0, 0.2]  # a triangle needs some room on the picture
        # Corners that agree are one point again.
        p = back(at @ m[:3, :3].T + m[:3, 3])
        n = back(n)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        _q, first, i = np.unique(np.round(np.concatenate([p * 1e5, n * 1e2, uv * 1e4], 1)).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        f = i.ravel()[tri]
        if np.linalg.det(m[:3, :3]) < 0:
            f = f[:, ::-1]
        have |= {f"v{k}": p[first], f"n{k}": n[first], f"uv{k}": uv[first], f"f{k}": f, f"img{k}": img, f"name{k}": g.name}
        k += 1
    np.savez_compressed(out, garments=k, **have)
    print(f"taken: {int((move != 0).any(1).sum())} points moved, {k} garments, paint on {(have['paint'][..., 3] > 0).mean() * 100:.1f} % of the skin")


dict(make=make, take=take)[mode]()
