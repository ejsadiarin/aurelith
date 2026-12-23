"""Emberwick's houses for the game: blender -b -P export_village.py -- <raw.glb>

One object per house, `<name>-glow` its lit part. `--picture <png>` renders the row instead.
Packed by scripts/assets/build-places.ts.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import build
import kit
from houses import HOUSES
from kit import place, srgb
from street import STREET, yard

build.DETAIL = 0.0
args = sys.argv[sys.argv.index("--") + 1 :]


def main():
    kit.fresh(kit.Mood())
    total = 0
    made = {name: make() for name, make in {**HOUSES, **STREET}.items()}
    made |= {name: (s, g, {}) for name, (s, g) in yard().items()}
    for name, (s, g, extras) in made.items():
        ob = place(s.mesh(name), name=name)
        for k, v in extras.items():
            if v:
                ob[k] = v
        if g is None or not g.v:
            total += s.tris()
            print(f"{name:14s} {s.tris()}")
            continue
        c = np.array(srgb(0xFFB64E)) * 1.15
        g.c = [np.concatenate([np.broadcast_to(c, (len(q), 3)), np.ones((len(q), 1))], 1).astype(np.float32) for q in g.c]
        place(g.mesh(name + "-glow"), name=name + "-glow")
        total += s.tris() + g.tris()
        print(f"{name:14s} {s.tris() + g.tris()}")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=args[0], export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("village", total, "triangles")


main()
