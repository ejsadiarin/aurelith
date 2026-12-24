"""Set-pieces for the game: blender -b -P export_places.py -- <raw.glb>

The same builders as the pictures, with fewer cuts per tile. One object per
piece; `<name>-glow` is its lit part (vertex colour = light). Trees on the
isles are written as extras (x, y, z, scale) for the flora kit to grow.
Packed by scripts/assets/build-places.ts.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import build
import kit
import plants
import shore
import stone
from kit import Soup, place, srgb

build.DETAIL = 0.0
OUT = sys.argv[sys.argv.index("--") + 1]
GREEN = srgb(0x74C23A)
total = 0


def put(name, soup, **extras):
    global total
    me = soup.mesh(name)
    ob = place(me, name=name)
    for k, v in extras.items():
        ob[k] = v
    total += soup.tris()
    print(f"{name:14s} {soup.tris()}")
    return ob


def glow(name, soup, color, k=1.0):
    c = np.array(srgb(color)) * k
    soup.c = [np.concatenate([np.broadcast_to(c, (len(q), 3)), np.ones((len(q), 1))], 1).astype(np.float32) for q in soup.c]
    put(name + "-glow", soup)


def main():
    kit.fresh(kit.Mood())
    put("torii", build.torii(5.6, 5.0))
    s, g = build.shimenawa_shrine((0, 0, 0), 0.0, 9.0, 6.5)
    put("shrine", s)
    glow("shrine", g, 0xFFD98A)
    s, g = build.lantern_stone((0, 0, 0), 1.9)
    put("lantern", s)
    glow("lantern", g, 0xFFD98A)
    put("bridge", build.bridge((0, 0, 0), 7.0, 2.6, 0.95, 0.0))
    s, g, pts = build.pagoda((0, 0, 0), 3, 5.4)
    put("pagoda", s, lamps=[float(v) for p in pts for v in p])
    glow("pagoda", g, 0xFFD27E)
    s, g, pts = build.pagoda((0, 0, 0), 1, 5.0)
    put("pavilion", s, lamps=[float(v) for p in pts for v in p])
    glow("pavilion", g, 0xFFD27E)
    s, g = build.tower((0, 0, 0), 15.0, 3.2)
    put("tower", s)
    glow("tower", g, 0xFFE3A0)
    rnd = np.random.default_rng(6)
    pal = (srgb(0x4C5587), srgb(0x8683A6), srgb(0xD9C6B4))
    for name, r, dep, sd, nu, nv, n, keep in (("isle-a", 26, 44, 3, 120, 60, 13, 8.0), ("isle-b", 13, 27, 9, 84, 44, 7, 0.0), ("isle-c", 8, 17, 21, 60, 34, 4, 0.0)):
        s = Soup()
        lawn = stone.isle(s, sd, r, dep, (0, 0, 0), pal, nu, nv, 0.13, GREEN)
        spots = []
        while len(spots) < n * 4:
            x, y = rnd.uniform(-0.72, 0.72, 2) * r
            if math.hypot(x, y) > r * 0.74 or math.hypot(x, y) < keep or any((x - spots[i]) ** 2 + (y - spots[i + 1]) ** 2 < (r * 0.14 + 1.4) ** 2 for i in range(0, len(spots), 4)):
                continue
            spots += [float(x), float(y), float(lawn(x, y)) - 0.12, float(rnd.uniform(0.55, 0.85))]
        put(name, s, trees=spots, top=float(lawn(0, 0)))
    ring()
    for i, size in enumerate((1.0, 0.75, 0.5)):
        s = Soup()
        build.crystals(s, (0, 0, 0), size, 3 + i * 5, 9 - i * 2)
        put(f"crystal-{'abc'[i]}", s)
    for i in range(3):
        s = Soup()
        k = 18
        a = np.linspace(0, math.tau, k, endpoint=False)
        r = 1.0 + 0.28 * kit.noise(np.stack([np.cos(a) * 1.7 + i * 5, np.sin(a) * 1.7], 1), 1.0, i)
        rings = [(0.0, 0.085, 1.0), (0.9, 0.08, 1.0), (1.0, 0.05, 0.92), (0.99, -0.03, 0.6), (0.9, -0.2, 0.45)]
        v = np.concatenate([np.stack([np.cos(a) * r * q * 1.2, np.sin(a) * r * q, np.full(k, h)], 1) for q, h, _ in rings])
        f = stone.grid_faces(k, 5, True)[:, ::-1]
        c = np.repeat(np.array([np.array(srgb(0xEAF5FF)) * t if t > 0.8 else np.array(srgb(0x7FD0F5)) * t * 1.4 for _, _, t in rings]), k, 0)
        s.add(v, f, c, n=stone.normals(v, f))
        put(f"ice-{'abc'[i]}", s)
    s, g, c = build.lamp_post((0, 0, 0), 2.7, 0.0)
    put("lamp", s, light=[float(v) for v in c])
    glow("lamp", g, 0xFFB64E, 1.3)
    s = Soup()
    build.pumpkin(s, (0, 0, 0), 0.36, srgb(0xF2791D), 1)
    put("pumpkin", s)
    s = Soup()
    build.pumpkin(s, (0, 0, 0), 0.27, srgb(0xF7A031), 2)
    put("pumpkin-b", s)
    for i in range(3):
        s = Soup()
        build.flagstones(s, [(0, 0)], lambda x, y: np.zeros(np.shape(x)), srgb(0xEDE3DC), 0.5, 11 + i)
        put(f"flag-{'abc'[i]}", s)
    vine()
    at_the_sea()
    for name, r, h, sd in (("pillar-a", 17, 74, 4), ("pillar-b", 12, 58, 11), ("pillar-c", 21, 92, 23)):
        s = Soup()
        stone.pillar(s, sd, r, h, (0, 0, 0), nu=66, nv=40)
        put(name, s)
    far("alps", 200, 70, 8, [(-0.13, 0.0, 1.0, 0.13), (-0.3, 0.1, 0.62, 0.15), (0.06, 0.12, 0.6, 0.16), (0.3, 0.0, 0.72, 0.16), (0.44, 0.1, 0.5, 0.12), (-0.45, 0.0, 0.55, 0.12)], 0.33)
    far("peak", 130, 64, 5, [(0.0, 0.0, 1.05, 0.3), (-0.34, 0.1, 0.34, 0.16), (0.34, 0.12, 0.42, 0.2)], 0.42)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_extras=True, export_lights=False)
    print("places", total, "triangles")


def ring():
    s, g = Soup(), Soup()
    R, cz = 5.2, 6.2
    seg = 30
    for i in range(seg):
        a = -math.pi / 2 + (i + 0.5) / seg * math.tau
        if abs(((a - math.pi / 2 + math.pi) % math.tau) - math.pi) < 0.34:
            continue
        for rr, th, dp, col in ((R + 0.55, 1.1, 1.5, srgb(0x6F86BC)), (R + 1.2, 0.34, 1.8, srgb(0xA9BEE6))):
            build.block(s, (math.cos(a) * rr, 0, cz + math.sin(a) * rr), (th, dp, rr * math.tau / seg * 0.965), col, 0, 0.07, tilt=(0, -a), wob=0.05, seed=i)
        if i % 2:
            for side in (-1, 1):
                build.block(g, (math.cos(a) * (R + 0.55), 0.77 * side, cz + math.sin(a) * (R + 0.55)), (0.16, 0.05, 0.66), (1, 1, 1), 0, 0.0, tilt=(0, -a))
    for i in range(9):
        a = math.pi / 2 + 0.52 + i * (math.tau - 1.04) / 8
        build.block(s, (math.cos(a) * (R + 2.0), 0, cz + math.sin(a) * (R + 2.0)), (1.5, 0.5, 0.42), srgb(0xA9BEE6), 0, 0.05, tilt=(0, -a))
    for i in range(6):
        for side in (-1, 1):
            build.block(s, (0, side * (3.6 - i * 0.55), 0.1 + i * 0.16), (9.6 - i * 0.6, 0.8, 0.3), srgb(0x9DB0DA), bevel=0.04, seed=i)
    for x, y, h in ((-7.4, -3.0, 5.2), (7.4, -3.2, 4.4), (-10.0, 0.4, 6.4), (10.2, 0.2, 6.0), (-13.0, -3.8, 2.6), (13.2, -4.2, 3.2)):
        build.block(s, (x, y, 0.1), (1.7, 1.7, 0.9), srgb(0x8EA3D2), 0.2 * x, 0.08)
        build.lathe(s, [(0.62, 0.5), (0.56, h * 0.5), (0.5, h)], 12, srgb(0x9DB0DA), (x, y, 0), False)
        build.block(s, (x, y, h + 0.2), (1.6, 1.6, 0.42), srgb(0xA9BEE6), 0.2 * x, 0.08)
        build.block(s, (x, y, h + 0.46), (1.5, 1.5, 0.18), srgb(0xFFFFFF), 0.2 * x, 0.08)
    put("ring", s, portal=[0.0, 0.0, cz, R])
    glow("ring", g, 0x7CF5FF, 1.6)


def at_the_sea():
    s, g, pts = shore.pier()
    put("pier", s, lamps=[float(v) for p in pts for v in p])
    glow("pier", g, 0xFFD27E, 1.3)
    put("sailboat", shore.sailboat())
    put("rowboat", shore.rowboat())
    s, g, z = shore.lighthouse()
    put("lighthouse", s, light=float(z))
    glow("lighthouse", g, 0xFFE9A8, 1.8)
    for i, col in enumerate((0xFFB6A0, 0xFFE3C2, 0xF2A8C4)):
        put(f"shell-{'abc'[i]}", shore.scallop(0.16 + 0.05 * i, srgb(col)))
    put("starfish", shore.starfish(0.2, srgb(0xFF7A50)))
    for i in range(2):
        put(f"driftwood-{'ab'[i]}", shore.driftwood(3 + i * 4))


def vine():
    s, g = Soup(), Soup()
    p = np.array([(0.06 * math.sin(q * 5), 0.04 * math.cos(q * 4), -4.6 * q) for q in np.linspace(0, 1, 9)])
    plants.tube(s, p, np.full(9, 0.014), (srgb(0x16304E), srgb(0x2C5E7A)), 4, lump=0, tip=False)
    for q in range(5):
        c = p[8 - q] if q < 1 else p[8 - q]
        build.lathe(g, [(0, -0.17), (0.045, -0.08), (0.055, 0.0), (0.0, 0.11)], 5, (1, 1, 1), c + np.array([0, 0, -0.08]), False)
    put("vine", s)
    glow("vine", g, 0x8CFFF0, 1.4)


def far(name, res, ny, seed, peaks, snow):
    """A far range one unit wide, its colour coded: r = rock tone, a = snow."""
    ob = stone.range_(name, 1.0, 0.36 if name == "alps" else 0.47, 0.26 if name == "alps" else 0.29, (0, 0, 0), seed, res, peaks, snow, ((0, 0, 0), (0.5, 0.5, 0.5), (1, 1, 1)), (2.0, 2.0, 2.0), mat=plants.material_bark())
    me = ob.data
    ob.name = name
    me.materials.clear()
    c = np.empty(len(me.vertices) * 4, np.float32)
    layer = me.color_attributes["Col"]
    layer.data.foreach_get("color", c)
    c = c.reshape(-1, 4)
    s = np.clip(c[:, 0] - 1.0, 0, 1)
    out = np.stack([np.clip(c[:, 0], 0, 1), s, s, np.ones(len(s))], 1).astype(np.float32)
    layer.data.foreach_set("color", out.ravel())
    global total
    total += len(me.polygons) * 2
    print(name, len(me.polygons) * 2)


main()
