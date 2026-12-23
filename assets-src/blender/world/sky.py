"""Sky dome, heaped clouds, sea of clouds, aurora, water."""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

import kit
from kit import Soup, fbm, noise, place, smooth, srgb
from plants import unit


def dome(radius=3200):
    m = kit.MOOD

    def build(g, out):
        d = g.vec("SCALE", g.geo("Incoming"))
        d.s.node.inputs[3].default_value = -1.0
        x, y, z = g.xyz(d)
        h = z.max(0.0)
        col = g.mix(srgb(m.horizon), srgb(m.sky), (h / 0.32).sat() ** 0.62)
        col = g.mix(col, srgb(m.zenith), h.step(0.12, 0.85))
        sd = g.dot(d, m.sun_dir).max(0.0)
        if m.cirrus > 0:
            # Combed high cloud: noise drawn out along the wind.
            k = 1.0 / (h + 0.22)
            p = g.join(x * k * 0.55 + y * k * 0.25, y * k * 1.9 - x * k * 0.7, 0.0)
            a = g.noise(p, 1.5, 7.0, 0.9, rough=0.6)
            b = g.noise(g.vec("ADD", p, (4.0, 9.0, 0.0)), 0.55, 2.0)
            w = a.step(0.46, 0.8) * b.step(0.4, 0.66) * h.step(0.03, 0.2)
            col = g.mix(col, srgb(m.cloud[2]), w * m.cirrus)
        col = g.add(col, g.scale(srgb(m.haze_sun), (sd ** 6.0) * 0.28 * m.glow + (sd ** 40.0) * 0.5 * m.glow))
        col = g.add(col, g.scale(srgb(m.sun), (sd ** 2600.0).step(0.35, 0.6) * 5.0 * m.glow + (sd ** 380.0) * 0.8 * m.glow))
        if m.stars > 0:
            v = g.voronoi(d, 150.0, "F1", "Distance")
            tone = g.rgb(g.voronoi(d, 150.0, "F1", "Color"))
            star = v.step(0.16, 0.02) * tone[0].step(0.62, 0.95)
            big = g.voronoi(d, 38.0).step(0.05, 0.0)
            veil = g.noise(g.vec("MULTIPLY", d, (1.0, 1.0, 2.4)), 2.2, 6.0, 0.6).step(0.5, 0.78)
            col = g.add(col, g.scale(g.mix((1.0, 0.86, 0.75), (0.72, 0.86, 1.0), tone[1]), (star * 1.4 + big * 2.4) * h.step(0.02, 0.3) * m.stars))
            col = g.add(col, g.scale(srgb(0x6A6FD8), veil * 0.16 * m.stars))
        e = g.node("ShaderNodeEmission")
        g.put(e.inputs[0], col)
        g.l.new(e.outputs[0], out.inputs[0])

    me = bpy.data.meshes.new("dome")
    import bmesh

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=radius)
    bm.to_mesh(me)
    bm.free()
    return kit.no_shadow(place(me, kit.material("dome", build)))


def cloud_material(haze=0.35, power=1.0):
    m = kit.MOOD

    def build(g, out):
        r, l, u, a = g.image(os.path.join(kit.TEX, "clouds.png"), g.uv(), "CLIP")
        side, back, dim = g.rgb(g.attr("Col"))
        s = g.lerp(l, r, side) * 0.78 + u * 0.22
        s = s.step(0.07, 0.62)
        lo, mid, hi = (srgb(c) for c in m.cloud)
        col = g.mix(g.mix(lo, mid, (s * 2.0).sat()), hi, (s * 2.0 - 1.0).sat())
        # Silver lining: thin edges burn when the sun is behind them.
        col = g.add(col, g.scale(srgb(m.haze_sun), a.step(0.95, 0.25) * back * 0.9))
        col = g.mix(col, srgb(m.haze), dim)
        e = g.node("ShaderNodeEmission")
        g.put(e.inputs[0], g.scale(col, power))
        t = g.node("ShaderNodeBsdfTransparent")
        mx = g.node("ShaderNodeMixShader")
        g.put(mx.inputs[0], a * g.attr("Col", "Alpha"))
        g.l.new(t.outputs[0], mx.inputs[1])
        g.l.new(e.outputs[0], mx.inputs[2])
        g.l.new(mx.outputs[0], out.inputs[0])

    return kit.material("clouds", build, alpha=True, blend=True)


def clouds(items, eye):
    """items: (azimuth°, base elevation°, width°, sprite 0–7, flip, haze 0–1, opacity); azimuth from +y clockwise."""
    m = kit.MOOD
    eye = np.array(eye, np.float64)
    soup = Soup()
    items = sorted(items, key=lambda q: -(q[5]))
    for k, (az, el, wide, sprite, flip, dim, alpha) in enumerate(items):
        dist = 2900 - k * 14.0
        a, e = math.radians(az), math.radians(el)
        f = np.array([math.sin(a), math.cos(a), 0.0])
        right = np.array([math.cos(a), -math.sin(a), 0.0])
        up = np.array([0, 0, 1.0])
        w = dist * math.tan(math.radians(wide) / 2) * 2
        h = w * 640 / 1024
        c = eye + f * dist + up * (dist * math.tan(e) - h * 0.1)
        v = [c - right * w / 2, c + right * w / 2, c + right * w / 2 + up * h, c - right * w / 2 + up * h]
        col, row = sprite % 4, sprite // 4
        e0 = 0.002
        u0, u1 = (col + e0) / 4, (col + 1 - e0) / 4
        if flip:
            u0, u1 = u1, u0
        v0, v1 = (1 - row) / 2 + e0, (2 - row) / 2 - e0
        s = np.array(m.sun_dir)
        side = float(np.dot(s, right)) * 0.5 + 0.5
        if flip:
            side = side  # the picture is mirrored: right stays right through u
            side = 1 - side
        back = max(0.0, float(np.dot(s, f))) ** 2
        soup.add(v, [[0, 1, 2, 3]], [[side, back, dim, alpha]] * 4, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [[0, 0, 1]] * 4)
    ob = place(soup.mesh("clouds"), cloud_material())
    return kit.no_shadow(ob)


def cumulus_ring(eye, seed=1, arc=(-60, 60), n=16, base=2.0, size=(14, 34), haze=0.35):
    """A bank of cloud along the horizon, big ones apart, small ones between."""
    rnd = np.random.default_rng(seed)
    out = []
    for i in range(n):
        az = arc[0] + (arc[1] - arc[0]) * (i + rnd.uniform(-0.3, 0.3)) / max(1, n - 1)
        wide = rnd.uniform(*size)
        out.append((az, base + rnd.uniform(-1.0, 2.0), wide, int(rnd.integers(0, 8)), bool(rnd.integers(0, 2)), haze * rnd.uniform(0.3, 1.0), 1.0))
    return clouds(out, eye)


def puff_material(name="puff", lo=None, mid=None, hi=None):
    m = kit.MOOD
    lo, mid, hi = (srgb(c) for c in (lo or m.cloud[0], mid or m.cloud[1], hi or m.cloud[2]))

    def build(g, out):
        n = g.geo("Normal")
        p = g.geo("Position")
        sun = kit.light_terms(g, None, (0.0, 0.75))[0]
        wrap = (g.dot(n, m.sun_dir) * 0.5 + 0.5)
        s = (wrap * 0.55 + sun * 0.5 + (g.noise(p, 0.12, 4.0) - 0.5) * 0.3 + g.xyz(n)[2] * 0.12).sat()
        a = g.node("ShaderNodeAmbientOcclusion", samples=8)
        g.put(a.inputs["Distance"], 14.0)
        s = s * g.lerp(0.45, 1.0, kit.Sock(g, a.outputs["AO"]))
        col = g.mix(g.mix(lo, mid, (s * 2.0).sat()), hi, (s * 2.0 - 1.0).sat())
        f = 1.0 - g.dot(n, g.geo("Incoming")).abs()
        back = (-(g.dot(g.geo("Incoming"), m.sun_dir))).max(0.0) ** 3.0
        col = g.add(col, g.scale(srgb(m.haze_sun), f.step(0.5, 1.0) * back * 0.55))
        kit.surface(g, out, col)

    return kit.material(name, build)


def cloud_sea(level, inner, outer, seed=1, res=900, height=26.0, holes=(), yaw=None, wedge=130.0):
    """A sea of cloud: billows in polar rows round the origin, finer near the eye."""
    a = np.linspace(-math.radians(wedge) / 2, math.radians(wedge) / 2, res) + (yaw or 0)
    r = inner * (outer / inner) ** np.linspace(0, 1, int(res * 0.75))
    A, R = np.meshgrid(a, r)
    x, y = np.cos(A) * R, np.sin(A) * R
    p = np.stack([x, y], -1)
    warp = np.stack([noise(p, 0.012, seed + 1), noise(p, 0.012, seed + 2)], -1) * 26
    h = 0
    for sc, am in ((0.0085, 1.0), (0.021, 0.5), (0.05, 0.22), (0.12, 0.085)):
        h = h + am * np.sqrt(np.clip(1 - cells(p + warp, sc, seed + int(sc * 1e4)) ** 2, 0, 1))
    z = level + height * (h - 1.1)
    for hx, hy, hr, hd in holes:
        z -= hd * np.exp(-((x - hx) ** 2 + (y - hy) ** 2) / hr ** 2)
    v = np.stack([x, y, z], -1).reshape(-1, 3)
    from stone import grid_faces, normals

    f = grid_faces(res, len(r))
    n = normals(v, f)
    if n[:, 2].mean() < 0:
        f = f[:, ::-1]
        n = -n
    return place(Soup().add(v, f, (1, 1, 1), n=n).mesh("cloudsea"), puff_material("cloudsea"))


def cells(p, scale, seed):
    """Distance to the nearest scattered point (0–1): round heads."""
    q = p * scale
    i = np.floor(q).astype(np.int64)
    best = np.full(q.shape[:-1], 9.0)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            cx, cy = i[..., 0] + dx, i[..., 1] + dy
            z = np.zeros_like(cx)
            ox, oy = kit._hash(cx, cy, z, seed), kit._hash(cx, cy, z + 1, seed)
            best = np.minimum(best, np.hypot(cx + ox - q[..., 0], cy + oy - q[..., 1]))
    return np.clip(best, 0, 1)


def aurora(eye, bands, colors=(0x35FFB0, 0x4FD8FF, 0xA24BFF), power=1.0):
    """Curtains: (azimuth°, elevation°, width°, height°, wave, strength)."""
    eye = np.array(eye, np.float64)
    c0, c1, c2 = (srgb(c) for c in colors)

    def build(g, out):
        u, v, _ = g.xyz(g.uv())
        s = g.attr("Col", "Alpha")
        rays = g.noise(g.join(u * 70.0, 0.0, 0.0), 1.0, 5.0, rough=0.7).step(0.28, 0.78)
        slow = g.noise(g.join(u * 9.0, 3.0, 0.0), 1.0, 2.0).step(0.3, 0.7)
        up = v.step(0.0, 0.05) * ((-(v * 3.1)).exp() * 1.25 + rays * (-(v * 1.7)).exp() * 0.55)
        k = up * (rays * 0.8 + 0.25) * (slow * 0.8 + 0.2) * v.step(1.0, 0.45) * u.step(0.0, 0.15) * u.step(1.0, 0.85) * s
        col = g.mix(g.mix(c0, c1, (v * 2.6).sat()), c2, v.step(0.28, 0.85))
        e = g.node("ShaderNodeEmission")
        g.put(e.inputs[0], g.scale(col, k * power * 1.6))
        t = g.node("ShaderNodeBsdfTransparent")
        ad = g.node("ShaderNodeAddShader")
        g.l.new(t.outputs[0], ad.inputs[0])
        g.l.new(e.outputs[0], ad.inputs[1])
        g.l.new(ad.outputs[0], out.inputs[0])

    soup = Soup()
    for i, (az, el, wide, high, wave, strength) in enumerate(bands):
        n = 160
        t = np.linspace(0, 1, n)
        a = np.radians(az + (t - 0.5) * wide)
        dist = 2500 - i * 60 + 260 * np.sin(t * wave + i * 1.7)
        lift = el + 3.2 * np.sin(t * wave * 0.8 + i) + 1.3 * np.sin(t * wave * 2.3 + i * 2)
        x, y = np.sin(a) * dist, np.cos(a) * dist
        z0 = dist * np.tan(np.radians(lift))
        z1 = dist * np.tan(np.radians(lift + high))
        v = np.concatenate([np.stack([x, y, z0], 1), np.stack([x, y, z1], 1)]) + eye
        k = np.arange(n - 1)
        soup.add(v, np.stack([k, k + 1, n + k + 1, n + k], 1), [[1, 1, 1, strength]] * (2 * n), np.concatenate([np.stack([t, 0 * t], 1), np.stack([t, 0 * t + 1], 1)]), [[0, 0, 1]] * (2 * n))
    return kit.no_shadow(place(soup.mesh("aurora"), kit.material("aurora", build, alpha=True, blend=True)))


def water(x0, x1, y0, y1, depth, res=360, ripple=0.05, scale=1.0, foam=0xFFFFFF, reflect=1.0, foam_width=0.5, sparkle=0.6):
    """Clear water at MOOD.water: refracted bed, planar reflection, lapping foam. depth(x, y) → metres."""
    m = kit.MOOD
    nx, ny = res, max(2, int(res * (y1 - y0) / (x1 - x0)))
    X, Y = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
    D = np.clip(depth(X, Y), -2, 30)
    v = np.stack([X, Y, np.full_like(X, m.water)], -1).reshape(-1, 3)
    from stone import grid_faces

    f = grid_faces(nx, ny)
    keep = (D.reshape(-1)[f] > -0.4).any(1)
    d = np.clip(D.reshape(-1) / 10 + 0.2, 0, 4)
    soup = Soup().add(v, f[keep], np.stack([d, d, d], 1), n=np.tile([0, 0, 1.0], (len(v), 1)))

    for kind in ("under", "mirror"):
        if kind not in bpy.data.images:
            bpy.data.images.new(kind, 8, 8, float_buffer=True)

    def build(g, out):
        p = g.geo("Position")
        dep = (g.rgb(g.attr("Col"))[0] - 0.2) * 10.0
        w = g.vec("MULTIPLY", p, (1.0, 1.0, 0.0))
        far = g.cam("View Distance")

        def wave(at):
            a = g.noise(g.vec("MULTIPLY", at, (0.5 / scale, 1.3 / scale, 0)), 1.0, 3.0, 0.5)
            b = g.noise(g.vec("MULTIPLY", at, (2.1 / scale, 4.0 / scale, 0)), 1.0, 2.0, 0.3)
            return a + b * 0.4

        e = 0.06 * scale
        h0 = wave(w)
        sx = (wave(g.vec("ADD", w, (e, 0, 0))) - h0) / e
        sy = (wave(g.vec("ADD", w, (0, e, 0))) - h0) / e
        calm = dep.step(0.0, 0.5) * 0.8 + 0.2
        kx, ky = sx * ripple * calm, sy * ripple * calm
        win = g.node("ShaderNodeTexCoord")
        u, v, _ = g.xyz(kit.Sock(g, win.outputs["Window"]))
        near = 1.0 / (far * 0.22 + 1.0)

        def look(kind, x, y):
            n = g.node("ShaderNodeTexImage", image=bpy.data.images[kind], extension="EXTEND", interpolation="Cubic")
            g.put(n.inputs[0], g.join(x, y, 0.0))
            return kit.Sock(g, n.outputs[0])

        bed = look("under", u + kx * near * 0.9, v + ky * near * 0.9)
        sky_ = look("mirror", u + kx * (near * 0.6 + 0.35), 1.0 - (v + ky * (near * 0.6 + 0.35)))
        n = g.vec("NORMALIZE", g.join(-(kx * 2.0), -(ky * 2.0), 1.0))
        cosv = g.dot(g.geo("Incoming"), n).max(0.0)
        fres = ((0.035 + ((1.0 - cosv) ** 4.0) * 0.86) * reflect).sat() * dep.step(0.0, 0.22)
        col = g.mix(bed, sky_, fres)
        wob = (g.noise(w, 0.9 / scale, 3.0) - 0.5) * foam_width * 1.3
        dd = dep + wob * 0.6
        line = dd.step(foam_width * 0.34, foam_width * 0.2) * dep.step(-0.05, 0.0)
        ring = (dd - foam_width * 0.95).abs().step(foam_width * 0.1, 0.0) * g.noise(w, 1.6 / scale, 2.0).step(0.45, 0.6) * 0.7
        lace = g.voronoi(g.vec("ADD", w, g.scale(g.join(g.noise(w, 1.2), g.noise(w, 1.3)), 0.8)), 1.6 / scale, "DISTANCE_TO_EDGE").step(0.09, 0.02) * dd.step(foam_width * 2.6, 0.0) * 0.55
        k = line.max(ring).max(lace)
        sun = kit.light_terms(g, None)[0]
        if sparkle > 0:
            half = g.vec("NORMALIZE", g.vec("ADD", g.geo("Incoming"), m.sun_dir))
            k = k.max((g.dot(n, half).max(0.0) ** 700.0).step(0.3, 0.6) * sun * sparkle)
        fc = kit.air(g, g.mul(srgb(foam), g.mix(srgb(m.shade), srgb(m.sun), sun)))
        col = g.mix(col, fc, k.sat() * 0.92)
        em = g.node("ShaderNodeEmission")
        g.put(em.inputs[0], col)
        g.l.new(em.outputs[0], out.inputs[0])

    ob = kit.no_shadow(place(soup.mesh("water"), kit.material("water", build)))
    kit.WATERS.append(ob)
    return ob


def fall(soup, top, drop, wide, out=(0, -1), throw=1.4, seed=1, n=26, m=60):
    """A ribbon of falling water; uv.y runs down in metres."""
    t = np.linspace(0, 1, m)
    u = np.linspace(-0.5, 0.5, n)
    U, T = np.meshgrid(u, t)
    o = np.array([out[0], out[1]], np.float64)
    o /= np.hypot(*o)
    s = np.array([-o[1], o[0]])
    fwd = throw * np.sqrt(T) + 0.12 * wide * noise(np.stack([U * 5, T * 2], -1), 1, seed)
    w = wide * (1 + 0.35 * T)
    x = top[0] + s[0] * U * w + o[0] * fwd
    y = top[1] + s[1] * U * w + o[1] * fwd
    z = top[2] - drop * T ** 1.15 + 0.2 * (1 - np.abs(U * 2) ** 2) * (1 - T)
    v = np.stack([x, y, z], -1).reshape(-1, 3)
    k = np.stack([U + 0.5, T * drop], -1).reshape(-1, 2)
    from stone import grid_faces

    soup.add(v, grid_faces(n, m), [[1, 1, 1, 1]] * len(v), k, np.tile([o[0] * 0.8, o[1] * 0.8, 0.6], (len(v), 1)))


def fall_material(tint=0x9BDDF5):
    def build(g, out):
        u, v, _ = g.xyz(g.uv())
        a = g.noise(g.join(u * 9.0, v * 0.085, 0.0), 1.0, 4.0, 0.2, rough=0.6)
        b = g.noise(g.join(u * 26.0, v * 0.16, 4.0), 1.0, 3.0)
        s = (a * 0.65 + b * 0.35).step(0.38, 0.62)
        col = g.mix(srgb(tint), (1.0, 1.0, 1.0), s)
        col = kit.lit(g, col, edge=(-0.2, 0.3), ao=0, through=0.4)
        edge = u.step(0.0, 0.1) * u.step(1.0, 0.9)
        kit.surface(g, out, col, edge * (0.62 + s * 0.38))

    return kit.material("fall", build, alpha=True, blend=True)


def mist(items, name="mist", color=None, eye=(0, 0, 0)):
    """Soft puffs that face the eye: (x, y, z, width, opacity, sprite)."""
    m = kit.MOOD
    soup = Soup()
    eye = np.array(eye, np.float64)
    for x, y, z, w, a, sp in sorted(items, key=lambda q: -np.hypot(q[0] - eye[0], q[1] - eye[1])):
        c = np.array([x, y, z])
        f = c - eye
        f[2] = 0
        f = f / np.linalg.norm(f)
        r = np.array([f[1], -f[0], 0])
        up = np.array([0, 0, 1.0])
        h = w * 0.625
        col, row = sp % 4, sp // 4
        u0, u1, v0, v1 = col / 4 + 0.001, (col + 1) / 4 - 0.001, (1 - row) / 2 + 0.002, (2 - row) / 2 - 0.002
        side = float(np.dot(m.sun_dir, r)) * 0.5 + 0.5
        d = np.linalg.norm(c - eye)
        dim = 1 - math.exp(-max(0, d - m.haze_start) / m.haze_far)
        soup.add([c - r * w / 2, c + r * w / 2, c + r * w / 2 + up * h, c - r * w / 2 + up * h], [[0, 1, 2, 3]], [[side, 0.2, dim * 0.8, a]] * 4, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [[0, 0, 1]] * 4)
    return kit.no_shadow(place(soup.mesh(name), cloud_material()))


def motes(points, sizes, color, power=6.0, name="motes"):
    """Glowing points: small bright balls (the lens gives them their halo)."""
    from plants import ico

    v, f = ico(1)
    soup = Soup()
    for p, s in zip(points, sizes):
        soup.add(v * s + np.array(p), f, (1, 1, 1))
    return kit.no_shadow(place(soup.mesh(name), kit.flat_glow(name, color, power)))
