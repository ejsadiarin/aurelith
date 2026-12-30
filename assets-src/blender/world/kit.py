"""Core of the anime world kit: shader maths, moods, cel materials, meshes, render.

The rules here are mirrored by the game (src/world/anime): one sun with a soft
two-step edge, shadows that are a colour and not a darkness, light that
bleeds through leaves, and air that thickens into the mood's haze.

Light is coded by colour so a cel material can tell its sources apart: the sun
is pure blue, warm lamps pure red, second lamps (mushrooms, crystals) green.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
TEX = os.path.join(ROOT, "assets-src", "textures", "world")


def srgb(h):
    """0xRRGGBB → linear rgb."""
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float64) / 255
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


def mixc(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


# ---------------------------------------------------------------- node maths


class Sock:
    """A socket (or constant) you can do arithmetic with."""

    def __init__(self, g, s):
        self.g, self.s = g, s

    def _m(self, op, *o):
        return self.g.math(op, self, *o)

    def __add__(self, o): return self._m("ADD", o)
    __radd__ = __add__
    def __mul__(self, o): return self._m("MULTIPLY", o)
    __rmul__ = __mul__
    def __sub__(self, o): return self._m("SUBTRACT", o)
    def __rsub__(self, o): return self.g.math("SUBTRACT", o, self)
    def __truediv__(self, o): return self._m("DIVIDE", o)
    def __rtruediv__(self, o): return self.g.math("DIVIDE", o, self)
    def __pow__(self, o): return self._m("POWER", o)
    def __neg__(self): return self._m("MULTIPLY", -1.0)
    def sin(self): return self._m("SINE")
    def exp(self): return self._m("EXPONENT")
    def abs(self): return self._m("ABSOLUTE")
    def fract(self): return self._m("FRACT")
    def max(self, o): return self._m("MAXIMUM", o)
    def min(self, o): return self._m("MINIMUM", o)
    def sat(self): return self.max(0.0).min(1.0)
    def step(self, a, b): return self.g.smooth(self, a, b)


class Graph:
    def __init__(self, tree):
        self.t = tree
        self.n = tree.nodes
        self.l = tree.links

    def node(self, kind, **kw):
        n = self.n.new(kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def put(self, inp, v):
        if isinstance(v, Sock):
            self.l.new(v.s, inp)
        elif isinstance(v, (tuple, list)):
            d = inp.default_value
            inp.default_value = tuple(v)[:len(d)] if len(v) >= len(d) else (*v, 1.0)
        else:
            inp.default_value = v

    def math(self, op, *a):
        n = self.node("ShaderNodeMath", operation=op)
        for i, v in enumerate(a):
            self.put(n.inputs[i], v)
        return Sock(self, n.outputs[0])

    def smooth(self, v, a, b):
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        flip = not isinstance(a, Sock) and not isinstance(b, Sock) and a > b
        self.put(n.inputs[0], v)
        self.put(n.inputs[1], b if flip else a)
        self.put(n.inputs[2], a if flip else b)
        self.put(n.inputs[3], 1.0 if flip else 0.0)
        self.put(n.inputs[4], 0.0 if flip else 1.0)
        return Sock(self, n.outputs[0])

    def mix(self, a, b, t):
        """Colours."""
        n = self.node("ShaderNodeMix", data_type="RGBA", clamp_factor=True)
        self.put(n.inputs[0], t)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return Sock(self, n.outputs[2])

    def lerp(self, a, b, t):
        n = self.node("ShaderNodeMix", data_type="FLOAT")
        self.put(n.inputs[0], t)
        self.put(n.inputs[2], a)
        self.put(n.inputs[3], b)
        return Sock(self, n.outputs[0])

    def blend(self, op, a, b, t=1.0):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=op, clamp_result=False)
        self.put(n.inputs[0], t)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return Sock(self, n.outputs[2])

    def mul(self, a, b): return self.blend("MULTIPLY", a, b)
    def add(self, a, b): return self.blend("ADD", a, b)

    def scale(self, c, k):
        n = self.node("ShaderNodeVectorMath", operation="SCALE")
        self.put(n.inputs[0], c)
        self.put(n.inputs[3], k)
        return Sock(self, n.outputs[0])

    def vec(self, op, a, b=None, out=0):
        n = self.node("ShaderNodeVectorMath", operation=op)
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[1], b)
        return Sock(self, n.outputs[out])

    def dot(self, a, b): return self.vec("DOT_PRODUCT", a, b, 1)

    def xyz(self, v):
        n = self.node("ShaderNodeSeparateXYZ")
        self.put(n.inputs[0], v)
        return [Sock(self, o) for o in n.outputs]

    def rgb(self, v):
        n = self.node("ShaderNodeSeparateColor")
        self.put(n.inputs[0], v)
        return [Sock(self, n.outputs[i]) for i in range(3)]

    def join(self, x, y, z=0.0):
        n = self.node("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            self.put(n.inputs[i], v)
        return Sock(self, n.outputs[0])

    def geo(self, name): return Sock(self, self._one("ShaderNodeNewGeometry").outputs[name])
    def cam(self, name): return Sock(self, self._one("ShaderNodeCameraData").outputs[name])
    def _one(self, kind):
        return next((n for n in self.n if n.bl_idname == kind), None) or self.node(kind)

    def attr(self, name, out="Color"):
        return Sock(self, self.node("ShaderNodeAttribute", attribute_name=name).outputs[out])

    def uv(self, name="UV"): return Sock(self, self.node("ShaderNodeUVMap", uv_map=name).outputs[0])

    def noise(self, p, scale, detail=2.0, dist=0.0, dims="3D", rough=0.5):
        n = self.node("ShaderNodeTexNoise", noise_dimensions=dims)
        self.put(n.inputs["Vector"], p)
        self.put(n.inputs["Scale"], scale)
        self.put(n.inputs["Detail"], detail)
        self.put(n.inputs["Roughness"], rough)
        self.put(n.inputs["Distortion"], dist)
        return Sock(self, n.outputs[0])

    def voronoi(self, p, scale, feature="F1", out="Distance", rand=1.0):
        n = self.node("ShaderNodeTexVoronoi", feature=feature)
        self.put(n.inputs["Vector"], p)
        self.put(n.inputs["Scale"], scale)
        self.put(n.inputs["Randomness"], rand)
        return Sock(self, n.outputs[out])

    def image(self, file, uv, wrap="REPEAT"):
        img = bpy.data.images.get(os.path.basename(file)) or bpy.data.images.load(file)
        img.colorspace_settings.is_data = True
        img.alpha_mode = "CHANNEL_PACKED"
        n = self.node("ShaderNodeTexImage", image=img, extension=wrap)
        self.put(n.inputs[0], uv)
        r, g, b = self.rgb(Sock(self, n.outputs[0]))
        return r, g, b, Sock(self, n.outputs[1])

    def triplanar(self, file, p, scale, sharp=5.0):
        """The four channels of a stroke texture laid on from three sides (z up)."""
        n = self.geo("True Normal")
        w = [(k.abs() ** sharp) for k in self.xyz(n)]
        total = w[0] + w[1] + w[2] + 1e-4
        x, y, z = [k / scale for k in self.xyz(p)]
        sides = [self.image(file, self.join(a, b)) for a, b in ((y, z), (x, z), (x, y))]
        return [(sides[0][c] * w[0] + sides[1][c] * w[1] + sides[2][c] * w[2]) / total for c in range(4)]


# ---------------------------------------------------------------- moods


class Mood:
    """The light, air and sky of a place. Colours are 0xRRGGBB."""

    sun_dir = (-0.55, -0.45, 0.7)  # toward the sun
    sun = 0xFFF3D6
    sun_power = 1.0
    shade = 0x7F9AD8  # what a surface is multiplied by out of the sun
    bounce = 0x9FC27A  # light off the ground, from below
    bounce_power = 0.18
    lamp = 0xFFB45E
    lamp2 = 0x7FF0FF
    zenith, sky, horizon = 0x2F7FDC, 0x74BFF2, 0xD9F1FB
    haze = 0xBFE3F7
    haze_sun = 0xFFF1CF  # the haze looking toward the sun
    haze_far = 900.0  # metres to 63 %
    haze_start = 25.0
    haze_low = 0.0  # extra ground mist: density at z = 0
    haze_low_height = 6.0
    haze_max = 0.96
    glow = 0.35  # sun disc and halo
    stars = 0.0
    cirrus = 0.5
    cloud = (0x8C9BE0, 0xC9D6F7, 0xFFFDF6)  # belly, body, sunlit
    water = None  # level of the water; everything under it is seen through it
    water_body = 0x1E8FA8  # what deep water turns to
    water_clear = 5.0  # metres to 63 %
    caustic = 0.45

    def __init__(self, **kw):
        for k, v in kw.items():
            if not hasattr(Mood, k):
                raise KeyError(k)
            setattr(self, k, v)
        self.sun_dir = tuple(Vector(self.sun_dir).normalized())


MOOD = Mood()


def set_mood(m):
    global MOOD
    MOOD = m


def drowned(g, col, sun=None):
    """Under the water line: a web of light on what lies shallow, then the water's own colour."""
    m = MOOD
    p = g.geo("Position")
    under = m.water - g.xyz(p)[2]
    warp = g.join(g.noise(p, 0.9), g.noise(g.vec("ADD", p, (7, 3, 1)), 0.9))
    q = g.vec("ADD", g.vec("MULTIPLY", p, (1, 1, 0)), g.scale(warp, 1.1))
    a = g.voronoi(q, 1.0, "DISTANCE_TO_EDGE")
    b = g.voronoi(g.vec("ADD", q, (3.7, 1.3, 0)), 1.7, "DISTANCE_TO_EDGE")
    web = a.step(0.16, 0.0) * 0.8 + b.step(0.14, 0.0) * 0.5
    col = g.mix(col, g.mul(col, (0.55, 0.62, 0.7)), under.step(-0.18, 0.02) * 0.8)
    if m.caustic > 0:
        k = web * under.step(0.02, 0.35) * under.step(3.5, 0.6) * m.caustic
        col = g.add(col, g.scale(g.mul(g.add(col, (0.12, 0.14, 0.14)), srgb(m.sun)), k * (1.0 if sun is None else sun * 0.9 + 0.1)))
    k = 1.0 - (-((under.max(0.0)) / m.water_clear)).exp()
    return g.mix(col, srgb(m.water_body), k)


def air(g, col, sun=None):
    """Aerial perspective: last step of every material."""
    m = MOOD
    if m.water is not None:
        col = drowned(g, col, sun)
    d = g.cam("View Distance")
    view = g.vec("SCALE", g.geo("Incoming"))
    view.s.node.inputs[3].default_value = -1.0
    toward = g.dot(view, m.sun_dir).max(0.0) ** 5.0
    k = 1.0 - (-((d - m.haze_start).max(0.0) / m.haze_far)).exp()
    if m.haze_low > 0:
        z = g.xyz(g.geo("Position"))[2]
        low = (-(z.max(-4.0) / m.haze_low_height)).exp() * (1.0 - (-((d - 4.0).max(0.0) * m.haze_low)).exp())
        k = 1.0 - (1.0 - k) * (1.0 - low.sat())
    return g.mix(col, g.mix(srgb(m.haze), srgb(m.haze_sun), toward * 0.8), k.min(m.haze_max))


# ---------------------------------------------------------------- materials


def material(name, build, alpha=False, blend=False, twosided=True):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    m.use_backface_culling = not twosided
    m.surface_render_method = "BLENDED" if blend else "DITHERED"
    m.use_transparent_shadow = alpha
    g = Graph(m.node_tree)
    out = g.node("ShaderNodeOutputMaterial")
    build(g, out)
    return m


def light_terms(g, normal=None, edge=(0.12, 0.42)):
    """(sun 0–1 with a soft step, warm lamps, second lamps) reaching this point."""
    d = g.node("ShaderNodeBsdfDiffuse")
    g.put(d.inputs[0], (1, 1, 1, 1))
    if normal is not None:
        g.put(d.inputs["Normal"], normal)
    s = g.node("ShaderNodeShaderToRGB")
    g.l.new(d.outputs[0], s.inputs[0])
    r, gr, b = g.rgb(Sock(g, s.outputs[0]))
    return g.smooth(b, *edge), r, gr


def lit(g, base, *, normal=None, edge=(0.12, 0.42), ao=0.6, ao_dist=1.6, through=0.0, thin=None, spec=0.0, gloss=30.0, rim=0.0, cavity=None, glow=None):
    """The anime light: colour × (coloured shade ↔ sun), bounce, lamps, sun through leaves, rim."""
    m = MOOD
    sun, warm, cool = light_terms(g, normal, edge)
    n = normal if normal is not None else g.geo("Normal")
    nz = g.xyz(n)[2]
    if ao > 0:
        a = g.node("ShaderNodeAmbientOcclusion", samples=8)
        g.put(a.inputs["Distance"], ao_dist)
        occ = Sock(g, a.outputs["AO"])
        occ = g.lerp(1.0, occ, ao)
    else:
        occ = 1.0
    if cavity is not None:
        occ = cavity * occ
    shade = g.scale(srgb(m.shade), (nz * 0.16 + 0.84) * occ) if not isinstance(occ, float) else g.scale(srgb(m.shade), nz * 0.16 + 0.84)
    shade = g.add(shade, g.scale(srgb(m.bounce), (0.5 - nz * 0.5) * m.bounce_power))
    sunlit = g.scale(srgb(m.sun), m.sun_power)
    light = g.mix(shade, sunlit, sun)
    # A thin saturated band where light turns to shade, as painters do it.
    band = (sun * (1.0 - sun) * 4.0)
    light = g.add(light, g.scale((0.16, 0.03, 0.0), band * 0.55))
    light = g.add(light, g.scale(srgb(m.lamp), warm.min(3.0)))
    light = g.add(light, g.scale(srgb(m.lamp2), cool.min(3.0)))
    col = g.mul(base, light)
    if through > 0:
        view = g.geo("Incoming")
        back = (-(g.dot(view, m.sun_dir))).max(0.0) ** 2.5
        k = (sun * 0.6 + 0.4) * back * through
        if thin is not None:
            k = k * thin
        col = g.add(col, g.scale(g.mul(base, sunlit), k))
    if spec > 0:
        h = g.vec("NORMALIZE", g.vec("ADD", g.geo("Incoming"), m.sun_dir))
        s = g.dot(n, h).max(0.0) ** gloss
        col = g.add(col, g.scale(sunlit, s.step(0.35, 0.6) * sun * spec))
    if rim > 0:
        f = 1.0 - g.dot(n, g.geo("Incoming")).abs()
        col = g.add(col, g.scale(g.mul(base, srgb(m.sky)), f.step(0.62, 0.95) * rim))
    if glow is not None:
        col = g.add(col, glow)
    return col


def surface(g, out, col, alpha=None):
    e = g.node("ShaderNodeEmission")
    if MOOD.water is not None:  # in the mirror pass nothing under the water line is drawn
        n = g.node("ShaderNodeAttribute", attribute_type="VIEW_LAYER", attribute_name="mirror")
        dry = 1.0 - Sock(g, n.outputs["Fac"]) * (MOOD.water + 0.0 - g.xyz(g.geo("Position"))[2]).step(0.0, 0.02)
        alpha = dry if alpha is None else dry * alpha
    g.put(e.inputs[0], air(g, col))
    if alpha is None:
        g.l.new(e.outputs[0], out.inputs[0])
        return
    t = g.node("ShaderNodeBsdfTransparent")
    mx = g.node("ShaderNodeMixShader")
    g.put(mx.inputs[0], alpha)
    g.l.new(t.outputs[0], mx.inputs[1])
    g.l.new(e.outputs[0], mx.inputs[2])
    g.l.new(mx.outputs[0], out.inputs[0])


def painted(name="painted", strokes=0.22, scale=3.0, edge=(0.12, 0.42), spec=0.0, rim=0.12, ao=0.65, ao_dist=1.2, hew=0.0):
    """Vertex colour under broad brushwork: wood, plaster, tiles, stone."""

    def build(g, out):
        broad, fine, beds, wash = g.triplanar(os.path.join(TEX, "strokes.png"), g.geo("Position"), scale)
        k = 1.0 + ((broad - 0.5) * 1.1 + (fine - 0.5) * 0.8 + (wash - 0.5) * 0.9) * strokes
        base = g.scale(g.attr("Col"), k)
        if hew > 0:  # hewn faces: flat tones with crisp borders, beds, pale nicks
            face = broad.step(0.44, 0.5) * 0.5 + broad.step(0.56, 0.61) * 0.5
            base = g.mix(base, g.mul(base, g.mix((0.62, 0.62, 0.8), (1.22, 1.18, 1.08), face)), hew)
            base = g.mix(base, g.mul(base, (0.6, 0.58, 0.74)), beds.step(0.42, 0.36) * hew * 0.8)
            base = g.mix(base, g.mul(base, (1.35, 1.3, 1.2)), fine.step(0.6, 0.66) * hew * 0.6)
        surface(g, out, lit(g, base, edge=edge, spec=spec, rim=rim, ao=ao, ao_dist=ao_dist))

    return material(name, build)


def leaves(name, kind, hue=0.16, through=0.9, edge=(0.05, 0.5)):
    """Leaf cards. `Col` = colour of the crown there, `shadow` alpha = depth inside the crown."""

    def build(g, out):
        r, half, seed, a = g.image(os.path.join(TEX, f"spray_{kind}.png"), g.uv(), "EXTEND")
        c = g.attr("Col")
        # Each leaf a little warmer or cooler, its light half lighter.
        k = 0.62 + r * 0.52 + (half - 0.5) * 0.16
        base = g.scale(c, k)
        base = g.mix(base, g.mul(base, (1.25, 1.02, 0.7)), ((seed - 0.5) * 2.0).max(0.0) * hue * 2)
        base = g.mix(base, g.mul(base, (0.82, 0.98, 1.2)), ((0.5 - seed) * 2.0).max(0.0) * hue * 2)
        deep = g.attr("Col", "Alpha")
        col = lit(g, base, edge=edge, through=through, thin=deep, ao=0.0, cavity=g.lerp(0.45, 1.0, deep))
        surface(g, out, col, a.step(0.38, 0.5))

    return material(name, build, alpha=True)


def flat_glow(name, color, power=3.0):
    def build(g, out):
        surface(g, out, g.scale(srgb(color), power))

    return material(name, build)


# ---------------------------------------------------------------- meshes


def collection(name, hidden=False):
    c = bpy.data.collections.new(name)
    if not hidden:
        bpy.context.scene.collection.children.link(c)
    return c


class Soup:
    """Fast mesh builder: vertices, triangles or quads, colour (rgba), uv, normals."""

    def __init__(self):
        self.v, self.f, self.c, self.uv, self.n, self.count = [], [], [], [], [], 0

    def add(self, v, f, c, uv=None, n=None):
        v = np.asarray(v, np.float32).reshape(-1, 3)
        f = np.asarray(f, np.int32)
        c = np.asarray(c, np.float32)
        if c.ndim == 1:
            c = np.broadcast_to(c, (len(v), len(c)))
        if c.shape[1] == 3:
            c = np.concatenate([c, np.ones((len(v), 1), np.float32)], 1)
        self.v.append(v)
        self.f.append(f + self.count)
        self.c.append(c)
        self.uv.append(np.zeros((len(v), 2), np.float32) if uv is None else np.asarray(uv, np.float32))
        self.n.append(np.full((len(v), 3), np.nan, np.float32) if n is None else np.asarray(n, np.float32))
        self.count += len(v)
        return self

    def merge(self, other, matrix=None, tint=None):
        """Another soup, moved by a 4×4 and optionally tinted."""
        if not other.v:
            return self
        v, c, n = other.verts(), np.concatenate(other.c).copy(), np.concatenate(other.n)
        if matrix is not None:
            M = np.array(matrix, np.float32)
            v = v @ M[:3, :3].T + M[:3, 3]
            n = n @ np.linalg.inv(M[:3, :3])
            n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        if tint is not None:
            c[:, :3] *= np.asarray(tint, np.float32)
        base = self.count
        self.v.append(v)
        self.c.append(c)
        self.n.append(n)
        self.uv.append(np.concatenate(other.uv))
        self.f.extend(f + base for f in other.f)
        self.count += len(v)
        return self

    def verts(self):
        return np.concatenate(self.v)

    def tris(self):
        return sum(len(f) * (f.shape[1] - 2) for f in self.f)

    def mesh(self, name, smooth=None):
        me = bpy.data.meshes.new(name)
        v = self.verts()
        loops = np.concatenate([f.ravel() for f in self.f])
        sizes = np.concatenate([np.full(len(f), f.shape[1], np.int32) for f in self.f])
        starts = np.concatenate([[0], np.cumsum(sizes)[:-1]]).astype(np.int32)
        me.vertices.add(len(v))
        me.vertices.foreach_set("co", v.ravel())
        me.loops.add(len(loops))
        me.loops.foreach_set("vertex_index", loops)
        me.polygons.add(len(sizes))
        me.polygons.foreach_set("loop_start", starts)
        me.update(calc_edges=True)
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        ca.data.foreach_set("color", np.concatenate(self.c).astype(np.float32).ravel())
        uvl = me.uv_layers.new(name="UV")
        uvl.data.foreach_set("uv", np.concatenate(self.uv)[loops].ravel())
        n = np.concatenate(self.n)
        if not np.isnan(n).any():
            me.polygons.foreach_set("use_smooth", np.ones(len(sizes), bool))
            me.normals_split_custom_set_from_vertices(n)
        elif smooth is not None:
            me.polygons.foreach_set("use_smooth", np.ones(len(sizes), bool))
            me.set_sharp_from_angle(angle=math.radians(smooth))
        me.validate()
        return me


def place(mesh, mat=None, at=(0, 0, 0), turn=0.0, size=1.0, coll=None, name=None, tilt=(0, 0)):
    ob = bpy.data.objects.new(name or mesh.name, mesh)
    if mat is not None and not mesh.materials:
        mesh.materials.append(mat)
    ob.location = at
    ob.rotation_euler = (tilt[0], tilt[1], turn)
    ob.scale = (size,) * 3 if not isinstance(size, (tuple, list)) else size
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def instance(coll, at, turn=0.0, size=1.0, tilt=(0, 0)):
    ob = bpy.data.objects.new(coll.name + "-i", None)
    ob.instance_type = "COLLECTION"
    ob.instance_collection = coll
    ob.location = at
    ob.rotation_euler = (tilt[0], tilt[1], turn)
    ob.scale = (size,) * 3 if not isinstance(size, (tuple, list)) else size
    bpy.context.scene.collection.objects.link(ob)
    return ob


def shadow_only(ob):
    ob.visible_camera = False
    ob.visible_glossy = False
    ob.visible_transmission = False
    return ob


def no_shadow(ob):
    ob.visible_shadow = False
    return ob


# ---------------------------------------------------------------- noise on arrays


def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 1274126177 + seed * 1442695040888963407 % (1 << 40)) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 15)) & 0xFFFFFF).astype(np.float32) / 0xFFFFFF


def noise(p, scale=1.0, seed=0):
    """Smooth value noise in [-1, 1] for (…, 2|3) points."""
    p = np.asarray(p, np.float64) * scale
    if p.shape[-1] == 2:
        p = np.concatenate([p, np.zeros((*p.shape[:-1], 1))], -1)
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                out = out + w * _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
    return (out * 2 - 1).astype(np.float32)


def fbm(p, scale=1.0, octaves=4, seed=0, gain=0.5):
    out, amp, total = 0, 1.0, 0
    for o in range(octaves):
        out = out + noise(p, scale * 2.03 ** o, seed + o * 17) * amp
        total += amp
        amp *= gain
    return out / total


def ridged(p, scale=1.0, octaves=5, seed=0, gain=0.55):
    out, amp, total, prev = 0, 1.0, 0, 1.0
    for o in range(octaves):
        r = (1 - np.abs(noise(p, scale * 2.07 ** o, seed + o * 31))) ** 2
        out = out + r * amp * prev
        total += amp
        prev = np.clip(r * 1.4, 0, 1)
        amp *= gain
    return out / total


def smooth(x, a, b):
    t = np.clip((np.asarray(x, np.float32) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- scene and render


def fresh(mood):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    WATERS.clear()
    set_mood(mood)
    s = bpy.context.scene
    w = bpy.data.worlds.new("World")
    s.world = w
    w.use_nodes = True
    for n in w.node_tree.nodes:
        if n.bl_idname == "ShaderNodeBackground":
            n.inputs[1].default_value = 0.0
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.color = (0, 0, 1)
    sun.energy = math.pi
    sun.angle = math.radians(0.6)
    sun.shadow_maximum_resolution = 0.02
    ob = bpy.data.objects.new("Sun", sun)
    ob.rotation_euler = Vector(mood.sun_dir).to_track_quat("Z", "Y").to_euler()
    s.collection.objects.link(ob)
    return s


def lamp(at, power=30.0, second=False, radius=0.25, reach=None):
    l = bpy.data.lights.new("Lamp", "POINT")
    l.color = (0, 1, 0) if second else (1, 0, 0)
    l.energy = power
    l.shadow_soft_size = radius
    if reach:
        l.use_custom_distance = True
        l.cutoff_distance = reach
    ob = bpy.data.objects.new("Lamp", l)
    ob.location = at
    bpy.context.scene.collection.objects.link(ob)
    return ob


def camera(at, look, lens=32.0, roll=0.0, focus=None, fstop=2.8):
    c = bpy.data.cameras.new("Cam")
    c.lens = lens
    c.clip_end = 6000
    c.clip_start = 0.05
    ob = bpy.data.objects.new("Cam", c)
    ob.location = at
    d = Vector(look) - Vector(at)
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    ob.rotation_euler.rotate_axis("Z", roll)
    if focus:
        c.dof.use_dof = True
        c.dof.focus_distance = focus
        c.dof.aperture_fstop = fstop
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.scene.camera = ob
    return ob


def flag(name, default=None):
    a = sys.argv
    return a[a.index(name) + 1] if name in a else default


def render(name, grade=None):
    """Render to linear, then grade (`post.py`) to a PNG. --size, --samples, --out"""
    import post

    s = bpy.context.scene
    s.render.engine = "BLENDER_EEVEE"
    w = int(flag("--size", "1280"))
    s.render.resolution_x, s.render.resolution_y = w, int(round(w * 9 / 16))
    e = s.eevee
    e.taa_render_samples = int(flag("--samples", "24"))
    e.use_shadows = True
    e.shadow_ray_count = 1
    e.shadow_step_count = 4
    e.shadow_pool_size = "1024"
    e.use_raytracing = True
    e.ray_tracing_method = "SCREEN"
    e.ray_tracing_options.resolution_scale = "1"
    e.ray_tracing_options.trace_max_roughness = 0.4
    e.use_fast_gi = False
    s.view_settings.view_transform = "Standard"
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "16"
    out = flag("--out", os.path.join(ROOT, ".shots", "worldart"))
    os.makedirs(out, exist_ok=True)
    exr = os.path.join(out, name + ".exr")
    s.render.filepath = exr
    if WATERS:
        two_passes(s, out, name)
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(exr)
    px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(img.size[1], img.size[0], 4)[::-1, :, :3]
    post.finish(px, os.path.join(out, name), sun=sun_on_screen(), **(grade or {}))
    os.remove(exr)
    print("wrote", os.path.join(out, name + ".jpg"))


WATERS = []


def two_passes(s, out, name):
    """What lies under the water, and what it mirrors, as pictures its material can bend."""
    cam = s.camera
    keep = s.eevee.taa_render_samples
    s.eevee.taa_render_samples = max(8, keep // 3)
    for w in WATERS:
        w.hide_render = True
    vl = s.view_layers[0]
    for kind in ("under", "mirror"):
        vl["mirror"] = 1.0 if kind == "mirror" else 0.0
        at, rot = cam.location.copy(), cam.rotation_euler.copy()
        dof = cam.data.dof.use_dof
        cam.data.dof.use_dof = False
        if kind == "mirror":
            f = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
            cam.location = (at.x, at.y, 2 * MOOD.water - at.z)
            cam.rotation_euler = Vector((f.x, f.y, -f.z)).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = os.path.join(out, f"{name}-{kind}.exr")
        bpy.ops.render.render(write_still=True)
        cam.location, cam.rotation_euler = at, rot
        cam.data.dof.use_dof = dof
        img = bpy.data.images[kind]
        img.source = "FILE"
        img.filepath = s.render.filepath
        img.reload()
    vl["mirror"] = 0.0
    for w in WATERS:
        w.hide_render = False
    s.eevee.taa_render_samples = keep
    s.render.filepath = os.path.join(out, name + ".exr")


def sun_on_screen():
    """Where the sun stands in the frame (0–1, y down) and whether it is in front."""
    from bpy_extras.object_utils import world_to_camera_view

    s = bpy.context.scene
    p = s.camera.location + Vector(MOOD.sun_dir) * 2000
    q = world_to_camera_view(s, s.camera, p)
    return (q.x, 1 - q.y, q.z > 0)
