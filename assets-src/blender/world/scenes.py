"""The six places: blender -b -P scenes.py -- <name> [--size 1920] [--samples 48] [--fast]"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import build
import kit
import plants
import sky
import stone
from kit import Mood, Soup, camera, fbm, instance, noise, painted, place, smooth, srgb

FAST = "--fast" in sys.argv


def many(n):
    return int(n * (0.35 if FAST else 1))


def vary(x, y, base, seed=4, a=0.2, warm=0.18):
    p = np.stack([np.asarray(x), np.asarray(y)], -1)
    k = 1 + a * fbm(p, 0.09, 3, seed)
    h = fbm(p, 0.035, 2, seed + 3)
    return np.array(base) * k[..., None] * (1 + h[..., None] * np.array([warm, 0.04, -warm * 0.6]))


def path_dist(x, y, pts):
    """Distance to a polyline."""
    p = np.stack([np.asarray(x, np.float64), np.asarray(y, np.float64)], -1)
    best = np.full(p.shape[:-1], 1e9)
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = np.array(a, float), np.array(b, float)
        d = b - a
        t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
        best = np.minimum(best, np.linalg.norm(p - (a + t[..., None] * d), axis=-1))
    return best


def spline(pts, n=60):
    pts = np.array(pts, float)
    q = np.concatenate([[2 * pts[0] - pts[1]], pts, [2 * pts[-1] - pts[-2]]])
    out = []
    for i in range(1, len(q) - 2):
        for t in np.linspace(0, 1, n // (len(pts) - 1), endpoint=False):
            a, b, c, d = q[i - 1 : i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(pts[-1])
    return np.array(out)


def put(soup, name, mat):
    return place(soup.mesh(name), mat)


def scatter(rnd, n, box, ok, gap=1.0):
    """Points in box (x0, x1, y0, y1) where ok(x, y), at least gap apart."""
    out = []
    for _ in range(n * 30):
        if len(out) >= n:
            break
        x, y = rnd.uniform(box[0], box[1]), rnd.uniform(box[2], box[3])
        if ok(x, y) and all((x - a) ** 2 + (y - b) ** 2 > gap * gap for a, b in out):
            out.append((x, y))
    return out


# ================================================================ cherry blossoms


def sakura():
    m = Mood(sun_dir=(-0.66, -0.3, 0.62), sun=0xFFF5E4, sun_power=1.06, shade=0xB7B6F0, bounce=0xF7B8D0, bounce_power=0.22, zenith=0x3E8FE6, sky=0x8CCBF5, horizon=0xFDE9F0,
             haze=0xE3DDF6, haze_sun=0xFFE6E0, haze_far=420, haze_start=22, cirrus=0.7, cloud=(0xB6A6E6, 0xE9DDF8, 0xFFFBF7), glow=0.4,
             water=0.0, water_body=0x2C8E9E, water_clear=4.5, caustic=0.5)
    kit.fresh(m)
    eye, look = (3.0, -14.5, 2.5), (-0.2, 4.0, 3.7)
    way = spline([(4.4, -14), (3.4, -9.5), (1.5, -4), (0.6, 0), (0.2, 5), (-0.6, 11), (-1.0, 16)], 90)

    def pond(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        w = 1.1 * noise(np.stack([x, y], -1), 0.22, 3) + 0.5 * noise(np.stack([x, y], -1), 0.6, 5)
        d = np.hypot((x + 9.0) / 1.25, (y - 3.5) / 1.35) - 5.6 + w
        stream = np.abs(y - 11.2 - 0.22 * (x + 4) - 0.6 * np.sin(x * 0.35)) - 1.5 + w * 0.5
        stream = np.where(x > -9, stream, 9)
        return np.minimum(d, stream)

    def height(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        h = 0.42 + 0.35 * fbm(p, 0.09, 3, 7)
        h += 4.2 * smooth(y, 15, 27) + 9 * smooth(y, 34, 75) * (0.7 + 0.5 * fbm(p, 0.03, 2, 2))
        h += 3.4 * smooth(np.abs(x - 1), 11, 34) * smooth(y, -4, 16)
        h += 0.5 * smooth(x, 5, 9)
        d = path_dist(x, y, way[::6])
        h = h + (0.38 - h) * smooth(d, 2.6, 0.9) * (y < 17)
        q = pond(x, y)
        bed = -1.5 * smooth(q, 0.0, -3.2) - 0.25
        return np.where(q < 1.4, bed + (h - bed) * smooth(q, -0.35, 1.4), h)

    grass = srgb(0x7CC73E)

    def ground(x, y, *a):
        c = vary(x, y, grass)
        d = path_dist(x, y, way[::4])
        dirt = np.array(srgb(0xCDB79C)) * (1 + 0.15 * fbm(np.stack([x, y], -1), 0.8, 2, 1))[..., None]
        k = smooth(d + 0.35 * noise(np.stack([x, y], -1), 0.9, 2), 1.25, 0.8)[..., None]
        c = c * (1 - k) + dirt * k
        q = pond(x, y)
        s = smooth(q + 0.3 * noise(np.stack([x, y], -1), 1.1, 6), 0.55, 0.05)[..., None]
        sand = np.array(srgb(0xD8CDB4)) * (0.82 + 0.3 * fbm(np.stack([x, y], -1), 1.4, 3, 9))[..., None]
        return c * (1 - s) + sand * s

    stone.land("land", -60, 60, -18, 110, height, ground, 760)
    sky.dome()
    sky.water(-24, 14, -8, 18, lambda x, y: -height(x, y), 420, ripple=0.035, foam=0xFFFFFF, foam_width=0.16)
    # Paving, bridge, torii in a row, hall on the hill.
    paint = painted("made", 0.16, 2.2, spec=0.12, rim=0.2)
    glow = build.glow_material("glow", 0xFFD98A, 1.5)
    s, g = Soup(), Soup()
    rnd = np.random.default_rng(4)
    stones = [(p[0] + off + rnd.uniform(-0.12, 0.12), p[1] + rnd.uniform(-0.12, 0.12)) for i, p in enumerate(way[::2]) for off in (-0.5, 0.42) if abs(p[1] - 11.2) > 2.2]
    build.flagstones(s, stones, height, srgb(0xEDE3DC), 0.5, 2)
    s.merge(build.torii(5.6, 5.0, (0.5, 0.6, 0.3), 0.06))
    s.merge(build.torii(5.2, 4.4, (-0.9, 15.4, 0.4), 0.05))
    s.merge(build.torii(4.8, 4.0, (-1.1, 20.6, 2.0), 0.03))
    s.merge(build.bridge((-0.55, 11.1, 0.35), 5.4, 2.5, 0.75, math.pi / 2 + 0.05))
    for i in range(14):
        build.block(s, (-1.05, 16.4 + i * 0.62, 0.36 + i * 0.29), (3.6, 0.72, 0.34), build.STONE_PALE, bevel=0.04, seed=i)
    hs, hg = build.shimenawa_shrine((-1.2, 31.5, 4.5), 0.0, 9.0, 6.5)
    s.merge(hs)
    g.merge(hg)
    for x, y, h in ((4.3, -5.4, 1.9), (3.5, 0.2, 1.9), (2.75, 5.8, 1.9), (-2.5, -0.9, 1.9), (-2.35, 6.1, 1.8), (1.6, 14.6, 1.8), (-3.6, 14.6, 1.8)):
        a, b = build.lantern_stone((x, y, float(height(x, y))), h)
        s.merge(a)
        g.merge(b)
        kit.lamp((x, y, float(height(x, y)) + h * 0.7), 14, reach=5)
    for i, (x, y, r) in enumerate(((-3.6, -0.8, 0.8), (-4.8, -2.6, 1.0), (-3.3, 8.7, 0.7), (-5.4, 9.6, 0.9), (-8.6, -3.8, 1.2), (-12.5, 0.6, 1.3), (-7.0, 3.0, 0.75), (-8.0, 3.7, 0.45), (5.6, 9.5, 0.8), (6.3, -8.9, 0.75), (-14.5, 7.0, 1.6), (4.2, 12.6, 0.6), (-1.8, -6.6, 0.5))):
        stone.rock(s, 60 + i, (r, r * 0.8, r * 0.62), (x, y, float(height(x, y)) + r * 0.12), i * 1.3, stone.GREY, level=5 if r > 0.6 else 4)
    put(s, "made", paint)
    kit.no_shadow(put(g, "glow", glow))
    # Trees: big ones frame the view, a wall of blossom behind.
    A = plants.tree("sk-a", "cherry", "cloud", 7.4, 4.9, 11, density=20, size=0.31, lean=(1.5, -0.4), bark=plants.BARK_CHERRY, trunk=0.42, split=0.38, moss=srgb(0x7FB04A))
    B = plants.tree("sk-b", "cherry-pale", "cloud", 6.8, 4.5, 23, density=20, size=0.3, lean=(-1.0, 0.2), bark=plants.BARK_CHERRY, trunk=0.36, split=0.36)
    C = plants.tree("sk-c", "cherry", "round", 6.4, 4.0, 31, density=16, size=0.32, bark=plants.BARK_CHERRY)
    D = plants.tree("sk-d", "green", "cloud", 7.6, 4.3, 5, density=7.5, size=0.5)
    P = plants.conifer("sk-p", 12, 2.9, 3, (0x1D5A4A, 0x35865A, 0x8CC46A))
    for c, x, y, t, k in ((A, -9.6, -4.6, 0.2, 1.05), (B, 10.8, -2.4, 2.0, 1.12), (A, -15, 10.5, 1.0, 1.05), (B, -8.4, 14.6, 4.0, 0.95), (C, 9.4, 8.2, 1.2, 1.0), (A, 8.4, 18.5, 2.6, 0.95), (C, -8.0, 21, 0.4, 1.05), (B, 13.5, 13, 5.0, 1.15), (D, 15, 4.8, 1.0, 1.0), (D, -20, 3.4, 2.0, 1.1)):
        instance(c, (x, y, float(height(x, y))), t, k)
    for x, y in scatter(rnd, 70, (-48, 48), lambda x, y: y > 20 and (abs(x + 1.2) > 7 + (y > 34) * -7) or (abs(x) > 17 and y > 6), 4.2) if False else scatter(rnd, 74, (-50, 50, 6, 95), lambda x, y: (y > 38 or abs(x + 1.2) > 9) and (abs(x) > 17 or y > 22), 4.3):
        c = (A, B, C, A, B, D, C, P)[rnd.integers(0, 8)]
        instance(c, (x, y, float(height(x, y))), rnd.uniform(0, 6), rnd.uniform(0.85, 1.35))
    bu = [plants.bush("sk-b%d" % i, l, 0.8, i + 2) for i, l in enumerate(("cherry", "green", "cherry-pale", "deep"))]
    for x, y in ((6.9, -4.2), (7.9, -6.0), (-3.4, -3.4), (4.9, 3.4), (5.7, 5.4), (-4.6, 13.4), (-5.9, 16.4), (3.4, 18.4), (-4.6, 19.4), (-10.6, -3.4)):
        instance(bu[rnd.integers(0, 4)], (x, y, float(height(x, y))), rnd.uniform(0, 6), rnd.uniform(0.8, 1.3))
    stone.range_("peak", 1500, 700, 430, (-190, 1000, -40), 5, 340, [(-0.05, 0.0, 1.12, 0.3), (-0.3, 0.1, 0.34, 0.16), (0.3, 0.12, 0.42, 0.2)], 0.42, (srgb(0x8E86C8), srgb(0xB3A6DC), srgb(0xD9CBEF)), srgb(0xFFF6FB))
    sky.clouds([(-32, 9, 40, 0, 0, 0.2, 1), (9, 11, 40, 2, 0, 0.05, 1), (28, 8, 30, 5, 1, 0.2, 1), (42, 5, 34, 4, 1, 0.2, 1), (4, 1.5, 22, 5, 0, 0.6, 1), (-14, 1.5, 24, 1, 1, 0.65, 1), (33, 2, 20, 6, 0, 0.5, 1), (-50, 2, 30, 5, 0, 0.5, 1)], eye)

    def mask(x, y):
        return smooth(path_dist(x, y, way[::4]) + 0.25 * noise(np.stack([x, y], -1), 1.2, 2), 0.95, 1.7) * smooth(pond(x, y), 0.25, 0.9)

    plants.meadow(eye, (0, 6), height, ground, count=many(360000), tall=0.24, mask=mask, far=60, tip=(1.3, 1.2, 0.9))
    fl = np.array(scatter(rnd, many(700), (-12, 12, -12, 16), lambda x, y: mask(np.array([x]), np.array([y]))[0] > 0.7 and noise(np.array([[x, y]]), 0.35, 8)[0] > 0.05, 0.08))
    plants.flowers(fl, height, (0xFFFFFF, 0xFFE27A, 0xFFB7D2, 0xC9B8FF), 0.055, 0.3)
    n = many(5200)
    x, y = rnd.uniform(-14, 12, n), -13 + 34 * rnd.random(n) ** 1.4
    z = height(x, y)
    wet = z < 0.0
    z = np.where(wet, 0.012, z + np.where(mask(x, y) > 0.3, 0.16, 0.09))
    plants.petals(np.stack([x, y, z], 1), (0xFFC4D9, 0xFFE3EC, 0xF7A0C0), 0.038, 3, True)
    n = many(520)
    d = 1.4 + 22 * rnd.random(n) ** 1.5
    a = rnd.uniform(-0.62, 0.62, n)
    plants.petals(np.stack([eye[0] - 0.1 + np.sin(a) * d, eye[1] + np.cos(a) * d, eye[2] + rnd.uniform(-0.28, 0.42, n) * d], 1), (0xFFB6D0, 0xFFE6EE, 0xFF9CC0), 0.036, 4)
    camera(eye, look, 25, focus=14, fstop=1.6)
    return dict(exposure=1.0, bloom=0.4, rays=0.22, rays_from=0.8, gain=(1.0, 1.0, 1.02), saturation=1.08)


# ================================================================ breathtaking


def skyfall():
    m = Mood(sun_dir=(-0.58, 0.1, 0.66), sun=0xFFF6DD, sun_power=1.06, shade=0x7FA6DC, bounce=0xBFE08A, zenith=0x1F74DA, sky=0x67B9F2, horizon=0xDDF4FB,
             haze=0xB9E0F6, haze_sun=0xF6F6E6, haze_far=1050, haze_start=40, haze_low=0.0003, haze_low_height=26, cirrus=0.75, cloud=(0x8FA3E2, 0xCFDCF8, 0xFFFEF8),
             water=0.0, water_body=0x1B86B8, water_clear=6.0, caustic=0.3)
    kit.fresh(m)
    eye, look = (0, -8, 47.6), (6, 90, 41.5)

    def lake(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        w = 22 * fbm(p, 0.011, 3, 4) + 5 * fbm(p, 0.05, 2, 5)
        body = np.hypot((x - 24) / 1.45, (y - 300) / 1.5) - 74 + w
        arm = np.abs(x - (14 + 46 * np.sin((y - 120) * 0.013) + (y - 250) * -0.12)) - (9 + 0.05 * (y - 60)) + w * 0.5
        arm = np.where((y > 70) & (y < 700), arm, 99)
        return np.minimum(body, arm)

    def height(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        h = 12 + 13 * fbm(p, 0.011, 4, 3) + 3 * fbm(p, 0.04, 3, 6)
        h += 95 * np.exp(-(np.hypot((x - 175), (y - 330) * 0.8) / 62) ** 2.2) * (1 + 0.25 * fbm(p, 0.03, 3, 9))
        h += 34 * smooth(np.abs(x + 20), 150, 380) + 12 * smooth(y, 500, 900)
        q = lake(x, y)
        h = np.where(q < 26, -5 * smooth(q, 0, -22) - 0.6 + (np.maximum(h, 2.5) + 0.6) * smooth(q, -1.5, 26), h)
        # The hill we stand on.
        k = 45.2 - 0.0048 * (x * 0.8 + 6) ** 2 - 0.035 * np.maximum(y + 6, 0) ** 1.75 + 1.3 * fbm(p, 0.07, 3, 11)
        return np.maximum(h, k)

    green = srgb(0x7ECB3C)

    def ground(x, y, z=None, nz=None):
        c = vary(x, y, green, a=0.16)
        p = np.stack([x, y], -1)
        far = smooth(np.asarray(y), 20, 60)[..., None]
        c = c * (1 + 0.24 * fbm(p, 0.018, 2, 8)[..., None] * far)
        if nz is not None:
            rock = np.array(srgb(0xC9B49C)) * (0.86 + 0.3 * fbm(np.stack([x * 0.3, y * 0.3, z * 1.6], -1), 0.09, 4, 2))[..., None]
            k = smooth(nz + 0.1 * fbm(p, 0.08, 3, 3), 0.8, 0.66)[..., None]
            c = c * (1 - k) + rock * k
        sand = np.array(srgb(0xEADBB0))
        s = smooth(lake(x, y) + 2 * noise(p, 0.06, 6), 3.2, 1.0)[..., None]
        return c * (1 - s) + sand * s

    stone.land("near", -90, 90, -14, 60, height, ground, 520)
    stone.land("valley", -520, 560, 40, 960, height, ground, 900)
    sky.dome()
    sky.water(-230, 330, 60, 720, lambda x, y: -height(x, y), 520, ripple=0.09, scale=7.0, foam=0xFFFFFF, foam_width=0.55, sparkle=1.0)
    paint = painted("made", 0.24, 11.0, rim=0.2, ao_dist=5, hew=0.6)
    s, g = Soup(), Soup()
    ds = []
    isles = [((46, 205, 80), 30, 50, 3), ((92, 232, 92), 15, 32, 9), ((-14, 214, 88), 13, 27, 14), ((8, 165, 58), 9, 18, 21), ((70, 330, 120), 20, 38, 27), ((-75, 420, 118), 17, 34, 33), ((128, 180, 60), 7, 13, 40)]
    for at, r, dep, sd in isles:
        lawn = stone.isle(s, sd, r, dep, at, (srgb(0x4C5587), srgb(0x8683A6), srgb(0xD9C6B4)), 260 if r > 14 else 160, 140 if r > 14 else 90, 0.13, green)
        ds.append((at, r, lawn))
    ts, tg = build.tower((ds[0][0][0] + 4, ds[0][0][1] + 6, ds[0][0][2] + float(ds[0][2](4, 6)) - 0.5), 17, 3.6)
    s.merge(ts)
    g.merge(tg)
    rnd = np.random.default_rng(6)
    for i, (x, y, r) in enumerate(((13.5, 1.5, 1.7), (15.6, 0.2, 1.1), (-9.5, 3.5, 1.3), (10.8, -1.2, 0.6), (4.6, 9.0, 0.9))):
        stone.rock(s, 30 + i, (r, r * 0.85, r * 0.6), (x, y, float(height(x, y)) + r * 0.1), i * 2.0, stone.WARM)
    put(s, "isles", paint)
    kit.no_shadow(put(g, "glow", build.glow_material("glow", 0xFFE3A0, 1.2)))
    f = Soup()
    a0, r0, l0 = ds[0]
    sky.fall(f, (a0[0] - 11, a0[1] - r0 * 0.9, a0[2] + 0.6), a0[2] + 0.6, 4.2, (-0.12, -1), 6, 3)
    sky.fall(f, (a0[0] + 13, a0[1] - r0 * 0.82, a0[2] + 0.4), a0[2] + 0.4, 2.0, (0.2, -1), 5, 4)
    a1, r1, _ = ds[1]
    sky.fall(f, (a1[0] - 3, a1[1] - r1 * 0.88, a1[2] + 0.4), a1[2] - 6, 2.4, (0, -1), 5, 5)
    kit.no_shadow(put(f, "falls", sky.fall_material(0x8FD3F2)))
    ms = []
    for x, y, w, z in ((a0[0] - 11.5, a0[1] - r0 - 6, 24, -1), (a0[0] - 6, a0[1] - r0 - 9, 15, -1), (a0[0] - 18, a0[1] - r0 - 8, 16, -1), (a0[0] + 14.5, a0[1] - r0 - 5, 13, -1), (a1[0] - 3, a1[1] - r1 - 5, 14, 4)):
        ms.append((x, y, z, w, 0.85, int(rnd.integers(0, 8))))
    for i in range(16):
        ms.append((rnd.uniform(-190, 230), rnd.uniform(240, 620), rnd.uniform(28, 74), rnd.uniform(60, 130), 0.5, int(rnd.choice([3, 5, 7, 1]))))
    sky.mist(ms, eye=eye)
    T = [plants.tree("v%d" % i, l, sh, h, sp, 60 + i, density=d, size=sz) for i, (l, sh, h, sp, d, sz) in enumerate((("green", "cloud", 9, 5.2, 3.4, 0.8), ("deep", "round", 10, 4.4, 3.4, 0.8), ("green", "round", 8.5, 4.4, 3.4, 0.78), ("teal", "cloud", 9, 5.0, 3.2, 0.8), ("gold", "round", 8, 4.2, 3.2, 0.78)))]
    for at, r, lawn in ds:
        for x, y in scatter(rnd, max(3, int(r * 0.9)), (-r * 0.75, r * 0.75, -r * 0.75, r * 0.75), lambda x, y: math.hypot(x, y) < r * 0.74 and math.hypot(x - 4, y - 6) > (7 if r > 25 else 0), r * 0.13 + 1.0):
            instance(T[rnd.integers(0, 4)], (at[0] + x, at[1] + y, at[2] + float(lawn(x, y)) - 0.1), rnd.uniform(0, 6), rnd.uniform(0.55, 0.85))

    def wood(x, y):
        z = float(height(x, y))
        if z < 2.6 or y < 46 or y > 760 or (y < 190 and -22 < x - 14 - 0.12 * y < 6):
            return False
        e = 2.0
        sl = abs(float(height(x + e, y)) - z) + abs(float(height(x, y + e)) - z)
        return sl < 1.7 and float(fbm(np.array([[x, y]]), 0.016, 3, 21)[0]) > -0.16 + 0.3 * rnd.random()

    n = many(2100)
    pts = []
    tries = 0
    while len(pts) < n and tries < n * 12:
        tries += 1
        y = 46 + 700 * rnd.random() ** 1.35
        x = rnd.uniform(-0.85, 0.85) * (y + 50) + 6
        if wood(x, y):
            pts.append((x, y))
    for x, y in pts:
        k = rnd.integers(0, 40)
        instance(T[4 if k == 0 else 3 if k < 5 else k % 3], (x, y, float(height(x, y)) - 0.1), rnd.uniform(0, 6), rnd.uniform(0.8, 1.5))
    big = plants.tree("hero", "green", "cloud", 10.5, 6.4, 77, density=11, size=0.42, lean=(3.0, -1.0), trunk=0.55, split=0.4, moss=srgb(0x7FB04A))
    instance(big, (-13.2, 4.6, float(height(-13.2, 4.6))), 0.4, 1.0)
    stone.range_("alps", 3000, 1100, 780, (-60, 1500, -20), 8, 620, [(-0.13, 0.0, 1.0, 0.13), (-0.3, 0.1, 0.62, 0.15), (0.06, 0.12, 0.6, 0.16), (0.3, 0.0, 0.72, 0.16), (0.44, 0.1, 0.5, 0.12), (-0.45, 0.0, 0.55, 0.12)], 0.33, (srgb(0x3F66B0), srgb(0x6B92D4), srgb(0xA9C6EE)))
    sky.clouds([(-38, 8, 44, 0, 0, 0.1, 1), (-22, 4.5, 26, 5, 1, 0.45, 1), (34, 6.5, 46, 2, 0, 0.05, 1), (50, 5, 40, 4, 1, 0.15, 1), (14, 4.0, 24, 1, 0, 0.55, 1), (-4, 4.0, 20, 6, 0, 0.6, 1), (24, 13, 16, 3, 0, 0.2, 0.95), (-8, 17, 15, 7, 1, 0.25, 0.9)], eye)
    plants.meadow(eye, (2, 40), height, ground, count=many(420000), tall=0.3, far=62, near=0.9, fov=88, tip=(1.32, 1.2, 0.85), mask=lambda x, y: smooth(np.asarray(y), 55, 40))
    f1 = scatter(rnd, many(2600), (-15, 17, -6.5, 14), lambda x, y: noise(np.array([[x, y]]), 0.2, 8)[0] > 0.02 or rnd.random() < 0.05, 0.07)
    plants.flowers(np.array(f1), height, (0xFFFFFF, 0xFFD94F, 0xFFFFFF, 0x9FB2FF, 0xFFB6C8), 0.075, 0.38)
    n = many(120)
    d = 2 + 22 * rnd.random(n)
    a = rnd.uniform(-0.7, 0.7, n)
    plants.petals(np.stack([eye[0] + np.sin(a) * d, eye[1] + np.cos(a) * d, eye[2] + rnd.uniform(-0.2, 0.4, n) * d], 1), (0xFFFFFF, 0xE8FFB0, 0xBFE86A), 0.03, 4)
    camera(eye, look, 24, focus=60, fstop=1.2)
    return dict(exposure=1.02, bloom=0.34, rays=0.0, saturation=1.1)


# ================================================================ cozy


def hearth():
    m = Mood(sun_dir=(0.66, 0.5, 0.2), sun=0xFF9F66, sun_power=1.25, shade=0x8675CC, bounce=0xE58A6A, bounce_power=0.2, lamp=0xFFA648, zenith=0x3A3F92, sky=0x8A6BBE, horizon=0xFFB27A,
             haze=0xB98CC0, haze_sun=0xFFB079, haze_far=190, haze_start=10, haze_low=0.006, haze_low_height=2.0, cirrus=0.8, cloud=(0x6A58A8, 0xC98AB4, 0xFFC38A), stars=0.45, glow=0.25,
             water=-0.2, water_body=0x3A4F8E, water_clear=3.0, caustic=0.2)
    kit.fresh(m)
    eye, look = (-2.4, -13.2, 1.95), (0.9, 2.0, 2.75)
    way = spline([(-2.2, -14), (-1.6, -10), (0.2, -6.4), (1.3, -3.2), (1.5, -1.2)], 60)

    def brook(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        return np.abs(x + 8.2 + 1.1 * np.sin(y * 0.32) + 0.18 * y) - 1.25 + 0.35 * noise(np.stack([x, y], -1), 0.7, 5)

    def height(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        h = 0.25 + 0.3 * fbm(p, 0.13, 3, 7) + 2.6 * smooth(y, 8, 40) + 1.1 * smooth(np.abs(x), 12, 30)
        flat = smooth(np.maximum(np.abs(x - 1.5) - 7.4, np.abs(y - 3.4) - 4.6), 2.5, 0)
        h = h * (1 - flat) + 0.25 * flat
        h = h + (0.18 - h) * smooth(path_dist(x, y, way[::5]), 1.8, 0.7)
        q = brook(x, y)
        return np.where(q < 1.1, -0.85 + (h + 0.85) * smooth(q, -0.9, 1.1), h)

    grass = srgb(0xC9A746)

    def ground(x, y, *a):
        c = vary(x, y, grass, a=0.25, warm=0.3)
        k = smooth(path_dist(x, y, way[::4]) + 0.3 * noise(np.stack([x, y], -1), 1.1, 2), 1.0, 0.6)[..., None]
        c = c * (1 - k) + np.array(srgb(0xB98E62)) * k
        s = smooth(brook(x, y), 0.5, 0.0)[..., None]
        return c * (1 - s) + np.array(srgb(0xA58C72)) * s

    stone.land("land", -45, 45, -16, 70, height, ground, 620)
    sky.dome()
    sky.water(-16, -3, -16, 24, lambda x, y: -0.2 - height(x, y), 300, ripple=0.04, foam_width=0.1, foam=0xFFE4CC)
    paint = painted("made", 0.2, 1.8, spec=0.05, rim=0.22, ao_dist=1.4)
    s, g, bulbs = Soup(), Soup(), Soup()
    box = []
    z0 = 0.25
    TILE = srgb(0xA8483E)
    B = build
    # Main hall across, a gabled front wing, a lean-to kitchen, an attic dormer.
    P = B.house_body(s, (2.4, 5.0, z0), 9.0, 5.2, 3.0, math.pi / 2 * 0, 0)
    B.house_body(s, (2.4, 5.0, z0), 5.2, 9.0, 3.0, math.pi / 2, 2.9)
    B.gable(s, (2.4, 5.0, z0 + 3.0), 5.2, 9.0, 2.9, TILE, 0.6, (26, 11), math.pi / 2, 0.2)
    B.house_body(s, (0.2, 1.7, z0), 4.0, 3.4, 3.2, 0, 3.1)
    B.gable(s, (0.2, 2.6, z0 + 3.2), 4.0, 5.2, 3.1, TILE, 0.62, (18, 12), 0, 0.14)
    B.house_body(s, (8.3, 4.6, z0), 3.0, 4.0, 2.2, 0, 1.4)
    B.gable(s, (8.3, 4.6, z0 + 2.2), 3.0, 4.0, 1.4, shade_(TILE, 1.12), 0.45, (14, 8), 0, 0.08)
    # Windows, door, porch.
    y1 = 1.7 - 1.7
    B.window(s, g, (0.2, y1 - 0.02, z0 + 1.85), 1.9, 1.5, 0, box)
    B.window(s, g, (0.2, y1 - 0.02, z0 + 4.25), 0.95, 1.1, 0, box)
    for x in (3.4, 6.0):
        B.window(s, g, (x + 0.55 * (x > 5), 2.38, z0 + 1.75), 1.15, 1.25, 0, box)
    B.window(s, g, (8.3, 2.58, z0 + 1.45), 1.1, 0.95, 0, box)
    B.window(s, g, (-1.82, 2.0, z0 + 1.85), 1.1, 1.3, -math.pi / 2, None)
    dx = 4.85
    B.block(s, (dx, 2.36, z0 + 1.35), (1.25, 0.16, 2.2), srgb(0x7E3B2C), bevel=0.03)
    B.block(g, (dx, 2.26, z0 + 1.95), (0.5, 0.03, 0.5), (1, 1, 1), bevel=0)
    for q in (-1, 1):
        B.block(s, (dx + q * 0.7, 2.3, z0 + 1.4), (0.16, 0.26, 2.4), B.WOOD_DARK, bevel=0.03)
        B.beam(s, (dx + q * 0.75, 2.3, z0 + 2.2), (dx + q * 0.75, 1.3, z0 + 2.75), 0.1, B.WOOD_DARK)
    B.block(s, (dx, 1.75, z0 + 0.12), (2.0, 1.3, 0.26), B.STONE, bevel=0.05)

    def porch(u, v):
        return (u - 0.5) * 2.3 + dx, 2.4 - v * 1.35, z0 + 3.15 - v * 0.62 - 0.0 * u

    B.panel(s, porch, 46, 31, TILE, 0.08, (9, 6), 0.045)
    B.block(s, (6.3, 6.2, z0 + 5.6), (1.0, 1.0, 3.6), B.STONE, bevel=0.06, wob=0.04)
    B.block(s, (6.3, 6.2, z0 + 7.45), (1.25, 1.25, 0.24), B.STONE_PALE, bevel=0.05)
    for q in (-0.22, 0.22):
        B.lathe(s, [(0.16, 0), (0.19, 0.3), (0.16, 0.34)], 10, TILE, (6.3 + q, 6.2, z0 + 7.5))
    B.barrel(s, (-2.6, -0.3, z0 - 0.05))
    B.barrel(s, (-3.45, 0.2, z0 - 0.05), 0.38, 0.9)
    B.barrel(s, (6.4, 1.7, z0 - 0.05), 0.4, 0.95)
    for i, (x, y, r) in enumerate(((-2.7, -1.5, 0.36), (-3.3, -1.15, 0.27), (3.5, -1.5, 0.42), (4.25, -1.05, 0.3), (3.0, -2.2, 0.22), (6.9, 0.7, 0.34), (-4.35, -6.2, 0.34), (-4.9, -5.7, 0.24))):
        B.pumpkin(s, (x, y, float(height(x, y)) - 0.03), r, (srgb(0xF2791D), srgb(0xF7A031), srgb(0xD9571B))[i % 3], i)
    rnd = np.random.default_rng(3)
    B.flagstones(s, [(p[0] + o + rnd.uniform(-0.08, 0.08), p[1]) for i, p in enumerate(way[::3]) for o in ((-0.36, 0.4) if i % 2 else (0.02,))], height, srgb(0xC9BFC4), 0.42, 5)
    B.fence(s, [(-6.0 + 0.1 * math.sin(i), -9.5 + i * 1.7) for i in range(6)], height)
    B.fence(s, [(4.4 + i * 1.7, -5.6 + 0.35 * i) for i in range(6)], height)
    lamps = []
    for x, y, t in ((-3.4, -6.6, 0.3), (3.3, -4.4, 2.8), (9.4, -1.0, 2.6)):
        a, b, c = B.lamp_post((x, y, float(height(x, y))), 2.7, t)
        s.merge(a)
        g.merge(b)
        lamps.append(c)
    for a, b, k in (((-2.1, 0.0, 3.5), (-3.0, -6.4, 2.95), 0.55), ((3.0, -0.35, 4.0), (2.75, -4.3, 3.05), 0.45), ((2.75, -4.3, 3.05), (8.8, -0.9, 3.0), 0.75), ((-2.1, 0.0, 3.5), (-8.5, 3.4, 3.7), 0.8)):
        c, d, pts = B.string_lights(a, b, k, 13)
        s.merge(c)
        bulbs.merge(d)
        for p in pts[1::4]:
            kit.lamp(p, 5, reach=4)
    put(s, "house", paint)
    kit.no_shadow(put(g, "glow", B.glow_material("glow", 0xFFB64E, 1.55)))
    kit.no_shadow(put(bulbs, "bulbs", B.glow_material("bulbs", 0xFFD37A, 2.4)))
    for c in lamps:
        kit.lamp(c, 300, reach=17)
    for x, y, z, p in ((0.2, -1.3, 1.6, 230), (3.4, 1.0, 1.8, 90), (6.6, 1.0, 1.8, 90), (4.85, 1.0, 2.3, 90), (8.3, 1.6, 1.5, 35), (-2.8, 2.0, 1.9, 45), (0.2, -0.8, 4.4, 25)):
        kit.lamp((x, y, z), p, reach=9)
    bp = np.array(box)
    plants.flowers(bp, lambda x, y: np.interp(np.arange(len(x)), np.arange(len(x)), bp[:, 2]) - 0.1, (0xFFF4F0, 0xFF9DB5, 0xFFD27A), 0.07, 0.14)
    A = plants.tree("m-a", "maple", "cloud", 8.6, 5.0, 12, density=11, size=0.42, lean=(1.6, -0.6), bark=plants.BARK, trunk=0.46, split=0.42)
    C = plants.tree("m-c", "amber", "cloud", 8.0, 4.6, 27, density=11, size=0.42, lean=(-1.2, -0.3), trunk=0.42)
    D = plants.tree("m-d", "maple", "round", 9.0, 4.4, 33, density=6, size=0.55)
    E = plants.tree("m-e", "gold", "round", 8.2, 4.2, 41, density=6, size=0.55)
    F = plants.conifer("m-p", 13, 3.0, 5, (0x1B2F4A, 0x2D4F63, 0x6A7F74))
    for c, x, y, t, k in ((A, -8.3, -2.2, 0.3, 1.0), (C, 11.8, 0.4, 2.2, 1.1), (A, -12.5, 6.0, 1.8, 1.1), (C, -6.6, 11.0, 0.2, 1.0), (D, 13.6, 9.0, 1.0, 1.1), (E, 6.0, 13.5, 0.4, 1.1), (D, -1.5, 13.0, 3.0, 1.1)):
        instance(c, (x, y, float(height(x, y))), t, k)
    for x, y in scatter(rnd, 60, (-40, 42, 12, 62), lambda x, y: y > 15 or abs(x) > 16, 3.8):
        instance((D, E, D, F, A, F)[rnd.integers(0, 6)], (x, y, float(height(x, y))), rnd.uniform(0, 6), rnd.uniform(0.85, 1.3))
    bu = [plants.bush("mb%d" % i, l, 0.75, 4 + i, density=22, size=0.2) for i, l in enumerate(("maple", "amber", "deep", "maple"))]
    for x, y, k in ((-1.9, -0.7, 0.75), (1.9, -0.55, 0.8), (2.9, 0.9, 0.7), (6.0, 1.1, 0.7), (7.4, 1.6, 0.8), (9.6, 1.5, 1.0), (-4.4, 1.2, 1.1), (-5.2, -4.4, 1.0), (4.9, -3.4, 0.8), (6.8, -3.4, 1.1), (-4.9, -8.6, 0.9), (2.6, -8.4, 0.85)):
        instance(bu[rnd.integers(0, 4)], (x, y, float(height(x, y))), rnd.uniform(0, 6), k)
    stone.range_("hills", 900, 400, 120, (60, 520, -8), 12, 260, [(-0.2, 0, 1.0, 0.2), (0.25, 0, 0.8, 0.2)], 0.9, (srgb(0x5A4E8E), srgb(0x7C66A4), srgb(0xB889B0)))
    sky.clouds([(-26, 6, 40, 1, 0, 0.35, 1), (24, 4, 40, 4, 0, 0.15, 1), (46, 6, 34, 0, 1, 0.2, 1), (6, 10, 22, 3, 1, 0.3, 0.9)], eye)
    sky.mist([(6.3 + 0.5 * i + 0.22 * i * i * 0.6, 6.2 + 0.2 * i, z0 + 7.5 + i * 1.15, 1.1 + i * 0.62, 0.8 - i * 0.06, (2, 0, 6, 4, 1, 5, 2, 0)[i]) for i in range(8)], "smoke", eye=eye)

    def mask(x, y):
        house = np.maximum(np.maximum(np.abs(x - 3.6) - 6.4, np.abs(y - 4.0) - 3.8), -9)
        return smooth(path_dist(x, y, way[::4]), 0.75, 1.3) * smooth(brook(x, y), 0.2, 0.7) * smooth(house, -0.2, 0.5) * smooth(np.maximum(np.abs(x - 0.2) - 2.1, np.abs(y - 1.6) - 1.9), -0.1, 0.4)

    plants.meadow(eye, (0.9, 2), height, ground, count=many(300000), tall=0.33, mask=mask, far=45, tip=(1.35, 1.12, 0.8))
    fl = np.array(scatter(rnd, many(1500), (-10, 12, -12, 3), lambda x, y: mask(np.array([x]), np.array([y]))[0] > 0.7 and noise(np.array([[x, y]]), 0.3, 8)[0] > -0.15, 0.08))
    plants.flowers(fl, height, (0xFFF4EE, 0xFFFFFF, 0xD8B8FF, 0xFFB08A), 0.06, 0.36)
    n = many(2600)
    x, y = rnd.uniform(-11, 12, n), rnd.uniform(-13, 3, n)
    ok = height(x, y) > -0.15
    plants.petals(np.stack([x, y, height(x, y) + np.where(mask(x, y) > 0.3, 0.2, 0.09)], 1)[ok], (0xE8652A, 0xF7B23A, 0xB8322E), 0.055, 3, True)
    n = many(260)
    d = 1.6 + 16 * rnd.random(n) ** 1.3
    a = rnd.uniform(-0.65, 0.65, n)
    plants.petals(np.stack([eye[0] + 0.2 * d + np.sin(a) * d, eye[1] + np.cos(a) * d, eye[2] + rnd.uniform(-0.2, 0.5, n) * d], 1), (0xF2803A, 0xFFC94F, 0xD8443A), 0.045, 4)
    k = many(70)
    sky.motes(np.stack([rnd.uniform(-7, 8, k), rnd.uniform(-10, 0, k), rnd.uniform(0.3, 2.6, k)], 1), rnd.uniform(0.008, 0.02, k), 0xFFE27A, 6)
    camera(eye, look, 26, focus=13, fstop=1.4)
    return dict(exposure=1.08, bloom=0.55, threshold=0.75, saturation=1.1, lift=(0.012, 0.004, 0.03), vignette=0.28)


def shade_(c, k):
    return tuple(x * k for x in c)


# ================================================================ golden


def cloudsea():
    m = Mood(sun_dir=(0.36, 0.86, 0.17), sun=0xFFC98A, sun_power=1.1, shade=0x8E78BE, bounce=0xFFB59A, bounce_power=0.32, zenith=0x5C6FC0, sky=0xF2A48C, horizon=0xFFE3A0,
             haze=0xF7BFA0, haze_sun=0xFFE7AE, haze_far=360, haze_start=14, haze_low=0.0, cirrus=0.9, cloud=(0xB77BA6, 0xF3AE9E, 0xFFEEC4), glow=1.0)
    kit.fresh(m)
    eye, look = (0, -16, 36.6), (4.0, 60, 30.5)
    green = srgb(0x9DB83E)
    sky.dome()
    s, g = Soup(), Soup()
    cliff = painted("cliff", 0.3, 9.0, rim=0.35, ao_dist=5, hew=0.75)
    P = (srgb(0x6A5688), srgb(0xA98BA0), srgb(0xF0C49C))
    specs = [  # x, y, radius, height
        (-25, 26, 11.5, 36), (31, 40, 13.5, 38), (2, 74, 9.0, 25), (-58, 88, 15, 40), (66, 104, 17, 44), (-22, 132, 15, 38), (34, 150, 16, 42), (-92, 168, 24, 52), (118, 190, 24, 50), (6, 205, 18, 47), (-48, 232, 20, 56), (76, 262, 22, 58), (-150, 300, 32, 66), (170, 320, 34, 70), (20, 330, 24, 62)]
    for i, (x, y, r, h) in enumerate(specs):
        q = 190 if i < 3 else 120 if i < 7 else 80
        stone.pillar(s, 11 + i * 3, r, h + 30, (x, y, -30), P, q, int(q * 0.9), moss=green, squash=1.0, dome=0.2)
        if i < 7:
            for k in range(3):
                a = i * 1.7 + k * 2.1
                rr = r * (0.42 + 0.12 * k)
                stone.pillar(s, 90 + i * 5 + k, rr, h * (0.42 + 0.17 * k) + 30, (x + math.cos(a) * r * 0.85, y + math.sin(a) * r * 0.85, -30), P, 90, 70, moss=green, dome=0.25)
    put(s, "cliffs", cliff)
    top = lambda i: specs[i][3] + specs[i][2] * 0.2 * 0.95
    made = painted("made", 0.14, 2.0, spec=0.2, rim=0.4, ao_dist=1.6)
    s = Soup()
    lights = []
    for i, tiers, w, dx, dy, t in ((0, 3, 5.4, -1.5, 1, 0.35), (1, 4, 6.0, 0.5, 0, 0.7), (2, 1, 5.0, 0, 0, 0.2), (5, 2, 5.5, 0, 0, 0.5), (6, 3, 5.6, 0, 0, 0.1)):
        x, y, r, h = specs[i]
        a, b, pts = build.pagoda((x + dx, y + dy, top(i) - 0.7), tiers, w, t, floor=3.0)
        s.merge(a)
        g.merge(b)
        lights += pts if i < 3 else []
    for p in lights[::2]:
        kit.lamp(p, 26, reach=7)

    def rope(a, b, sag):
        a, b = np.array(a, float), np.array(b, float)
        n = int(np.linalg.norm(b - a) / 0.42)
        t = np.linspace(0, 1, n)
        p = a + (b - a) * t[:, None]
        p[:, 2] -= sag * 4 * t * (1 - t)
        d = (b - a)[:2] / np.linalg.norm((b - a)[:2])
        o = np.array([-d[1], d[0], 0]) * 0.95
        turn = math.atan2(d[1], d[0])
        for k in range(n - 1):
            sl = math.atan2(p[k + 1][2] - p[k][2], np.linalg.norm(p[k + 1][:2] - p[k][:2]))
            build.block(s, (p[k] + p[k + 1]) / 2, (0.36, 1.9, 0.08), build.WOOD_PALE, turn, 0.015, tilt=(0, -sl), seed=k)
        for q in (-1, 1):
            plants.tube(s, p + o * q + np.array([0, 0, 1.05]), np.full(n, 0.055), (srgb(0x8A2A28), srgb(0xD04A36)), 6, lump=0)
            plants.tube(s, p + o * q, np.full(n, 0.05), (srgb(0x6A3A30), srgb(0xA0664A)), 6, lump=0)
            for k in range(0, n, 4):
                build.beam(s, p[k] + o * q, p[k] + o * q + np.array([0, 0, 1.08]), 0.05, build.RED)

    rope((-16.5, 33, top(0) - 1.5), (-3.6, 67, top(2) - 1.0), 5.0)
    rope((7.6, 68, top(2) - 1.0), (20.5, 48, top(1) - 2.0), 5.0)
    # The ledge we stand on.
    hs = Soup()

    def ledge(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        d = np.hypot(x / 1.9, y + 17) - 6.4 + 1.2 * noise(p, 0.35, 3)
        return 32.9 + 0.35 * fbm(p, 0.25, 3, 2) + 0.012 * x * x * 0.4 - 30 * smooth(d, 0, 9)

    lg = lambda x, y, *a: vary(x, y, green)
    stone.land("ledge", -30, 30, -20, 4, ledge, lg, 260)
    for i, (x, y, r) in enumerate(((8.4, -11.2, 0.9), (9.8, -11.8, 0.6), (-4.6, -9.6, 0.45))):
        stone.rock(s, 40 + i, (r, r * 0.8, r * 0.6), (x, y, float(ledge(x, y)) + 0.1), i, stone.WARM, moss=green)
    put(s, "made", made)
    kit.no_shadow(put(g, "glow", build.glow_material("glow", 0xFFD27E, 1.7)))
    A = plants.tree("c-a", "amber", "layers", 6.4, 3.6, 3, density=9, size=0.42, lean=(1.4, 0), trunk=0.3)
    B = plants.tree("c-b", "maple", "layers", 5.4, 3.2, 8, density=9, size=0.42, lean=(-1.2, 0), trunk=0.28)
    C = plants.tree("c-c", "green", "layers", 6.0, 3.4, 14, density=8, size=0.45, lean=(0.8, 0.6), trunk=0.28)
    D = plants.tree("c-d", "gold", "round", 5.5, 3.0, 19, density=7, size=0.45)
    H = plants.tree("c-h", "maple", "cloud", 8.0, 4.8, 24, density=12, size=0.36, lean=(3.4, 0.6), trunk=0.42, split=0.34)
    instance(H, (-11.8, -9.5, float(ledge(-11.8, -9.5))), 0.0, 1.0)
    rnd = np.random.default_rng(5)
    for i, (x, y, r, h) in enumerate(specs):
        n = (16, 18, 11, 14, 14, 12, 12)[i] if i < 7 else 16
        for k in range(n):
            a, d = rnd.uniform(0, math.tau), r * (0.55 + 0.42 * rnd.random())
            z = top(i) - 0.08 * r - (d / r) ** 6 * r * 0.35
            instance((A, B, C, D, A, B)[rnd.integers(0, 6)], (x + math.cos(a) * d, y + math.sin(a) * d, z), rnd.uniform(0, 6), rnd.uniform(0.55, 0.95) * (1.25 if i >= 7 else 1))
        if i < 7:
            for k in range(9):  # trees that cling to the wall
                a = rnd.uniform(math.pi * 1.0, math.tau)
                z = h * rnd.uniform(0.25, 0.85)
                q = r * (1 - 0.2 * (z + 30) / (h + 30)) * 0.93
                instance((A, B, C)[rnd.integers(0, 3)], (x + math.cos(a) * q, y + math.sin(a) * q, z), rnd.uniform(0, 6), rnd.uniform(0.4, 0.7), (math.sin(a) * -0.5, math.cos(a) * 0.5))
    sky.cloud_sea(11.0, 16, 2600, 4, 620 if FAST else 1000, 20.0, yaw=math.pi / 2)
    ms = []
    for i, (x, y, r, h) in enumerate(specs[:9]):
        for k in range(3):
            ms.append((x + rnd.uniform(-1.2, 1.2) * r, y - r * rnd.uniform(1.0, 1.5), rnd.uniform(6, 13), r * rnd.uniform(1.6, 2.8), 0.75, int(rnd.choice([1, 3, 5, 7]))))
    # Heaped heads riding on the sea, thicker with distance, parted round the near cliffs.
    for i in range(150):
        d = 26 + 620 * rnd.random() ** 1.7
        a = rnd.uniform(-0.75, 0.75)
        x, y = math.sin(a) * d, eye[1] + math.cos(a) * d
        w = rnd.uniform(12, 24) * (1 + d / 190)
        if any(math.hypot(x - q[0], y - q[1]) < q[2] * 0.7 for q in specs[:3]):
            continue
        ms.append((x, y, rnd.uniform(12, 17) - w * 0.06, w, rnd.uniform(0.7, 1.0), int(rnd.choice([0, 1, 3, 4, 5, 6, 7]))))
    sky.mist(ms, eye=eye)
    sky.clouds([(-36, 7, 42, 0, 0, 0.3, 1), (40, 6, 46, 4, 0, 0.15, 1), (-16, 3, 26, 5, 0, 0.6, 1), (14, 2.5, 26, 1, 1, 0.55, 1), (58, 12, 36, 2, 1, 0.1, 1), (-52, 14, 26, 3, 0, 0.3, 0.9)], eye)
    plants.meadow(eye, (0, 0), ledge, lg, count=many(110000), tall=0.24, far=16, near=0.8, fov=110, tip=(1.35, 1.15, 0.8), mask=lambda x, y: smooth(ledge(x, y), 31.4, 32.6))
    fl = np.array(scatter(rnd, many(260), (-9, 11, -13.5, -7.5), lambda x, y: ledge(x, y) > 32.3 and noise(np.array([[x, y]]), 0.5, 8)[0] > -0.1, 0.08))
    plants.flowers(fl, ledge, (0xFFFFFF, 0xFFC94F, 0xFF9A6A), 0.055, 0.42)
    n = many(200)
    d = 2 + 26 * rnd.random(n) ** 1.3
    a = rnd.uniform(-0.7, 0.7, n)
    plants.petals(np.stack([np.sin(a) * d, eye[1] + np.cos(a) * d, eye[2] + rnd.uniform(-0.3, 0.4, n) * d], 1), (0xF2803A, 0xFFC94F, 0xD8443A), 0.045, 4)
    birds(np.array([(10 + 3.2 * i + (i % 3) * 1.4, 95 + i * 3, 56 + 2.0 * math.sin(i * 2.1) + i * 0.3) for i in range(9)]), 1.3)
    camera(eye, look, 25, focus=60, fstop=1.6)
    return dict(exposure=1.02, bloom=0.5, threshold=0.85, rays=0.34, rays_from=0.9, saturation=1.08, lift=(0.02, 0.008, 0.02))


def birds(points, span):
    s = Soup()
    rnd = np.random.default_rng(2)
    for p in points:
        f = rnd.uniform(-0.2, 0.5)
        k = span * rnd.uniform(0.8, 1.1)
        v = np.array([(0, 0.25, 0), (0, -0.25, 0), (0.55, 0.05, 0.25 * f + 0.12), (0.5, -0.12, 0.25 * f + 0.1), (1, -0.18, f * 0.5), (-0.55, 0.05, 0.25 * f + 0.12), (-0.5, -0.12, 0.25 * f + 0.1), (-1, -0.18, f * 0.5)]) * k
        s.add(v + p, [[0, 1, 3, 2], [0, 5, 6, 1]], srgb(0xF4E9F0), n=[[0, 0, 1]] * 8)
        s.add(v + p, [[2, 3, 4], [5, 7, 6]], srgb(0x5E5A86), n=[[0, 0, 1]] * 8)
    kit.no_shadow(put(s, "birds", painted("bird", 0, ao=0)))


# ================================================================ mystic


def glowcap():
    m = Mood(sun_dir=(-0.3, 0.5, 0.8), sun=0x9FF2F0, sun_power=0.8, shade=0x3E72B8, bounce=0x3FC0D0, bounce_power=0.3, lamp=0x54DCFF, lamp2=0xC06BFF, zenith=0x0E3A5C, sky=0x1C6B80, horizon=0x48B7B4,
             haze=0x2C8C97, haze_sun=0x7FE6D8, haze_far=34, haze_start=5, haze_low=0.02, haze_low_height=1.2, haze_max=0.93, cirrus=0, stars=0, glow=0,
             water=0.0, water_body=0x0E5F84, water_clear=5.0, caustic=1.6)
    kit.fresh(m)
    eye, look = (0.9, -9.6, 1.75), (0.1, 2.0, 2.15)

    def brook(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        c = 1.9 + 1.7 * np.sin(y * 0.3 + 0.7) - 0.05 * y
        return np.abs(x - c) - (1.75 - 0.045 * np.clip(y, -10, 20)) + 0.45 * noise(np.stack([x, y], -1), 0.6, 5)

    def height(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        h = 0.5 + 0.5 * fbm(p, 0.16, 3, 7) + 1.6 * smooth(np.abs(x), 6, 20) + 0.8 * smooth(y, 4, 26)
        q = brook(x, y)
        return np.where(q < 1.3, -1.0 * smooth(q, 0.3, -1.3) - 0.1 + (h + 0.1) * smooth(q, -0.15, 1.3), h)

    base = srgb(0x3FC4B0)

    def ground(x, y, *a):
        c = vary(x, y, base, a=0.22, warm=-0.25)
        s = smooth(brook(x, y) + 0.2 * noise(np.stack([x, y], -1), 1.6, 2), 0.35, 0.0)[..., None]
        bed = np.array(srgb(0xB4D6CF)) * (0.75 + 0.55 * fbm(np.stack([x, y], -1), 1.6, 3, 4))[..., None]
        return c * (1 - s) + bed * s

    stone.land("land", -34, 34, -13, 50, height, ground, 620)
    sky.dome()
    sky.water(-6, 9, -13, 40, lambda x, y: -height(x, y), 420, ripple=0.012, scale=0.8, foam=0xBFF7F2, foam_width=0.07, sparkle=0, reflect=0.75)
    rnd = np.random.default_rng(8)
    s, g, lt = Soup(), Soup(), []
    BLUE = (srgb(0x1740C8), srgb(0x3E9BFF)), srgb(0x5FF0FF), False
    VIO = (srgb(0x5A22B8), srgb(0xB06BFF)), srgb(0xE08CFF), True
    TEAL = (srgb(0x067C78), srgb(0x2BE0B0)), srgb(0x86FFD8), False
    big = [(-3.9, -1.2, 2.5, 4.3, BLUE, (0.5, 0)), (5.9, 0.4, 2.9, 5.4, VIO, (-0.7, 0)), (-0.4, 3.2, 1.55, 3.1, BLUE, (0.15, 0)), (-6.4, 4.4, 2.6, 5.2, TEAL, (0.4, 0)), (-1.7, 8.6, 2.2, 5.0, VIO, (-0.2, 0)), (4.3, 6.6, 1.7, 3.6, TEAL, (0.3, 0)),
           (8.6, 7.4, 2.5, 5.6, BLUE, (-0.4, 0)), (-10.5, 9.4, 3.0, 6.6, BLUE, (0.6, 0)), (3.2, 13.6, 2.6, 6.0, BLUE, (0.2, 0)), (-5.6, 15, 2.8, 6.8, VIO, (0.2, 0)), (12.6, 13, 3.2, 7.2, VIO, (-0.5, 0)), (3.95, -3.3, 0.8, 1.55, TEAL, (-0.12, 0.05)), (-1.35, -2.6, 0.62, 1.2, TEAL, (0.1, 0))]
    for i, (x, y, r, h, (c, gl, v), ln) in enumerate(big):
        z = float(height(x, y))
        build.mushroom(s, g, (x, y, z), r, h, c, gl, i + 2, ln, 0.6, 12)
        lt.append(((x + ln[0], y + ln[1], z + h - r * 0.35), 110 * r * r, v, r * 7))
        if r > 2 and i < 8:
            sky_ = (x + ln[0], y + ln[1], z + h + r * 1.6)
            lt.append((sky_, 22 * r, v, r * 4))
    small = scatter(rnd, many(230) + 40, (-11, 12, -8.4, 14), lambda x, y: brook(x, y) > 0.35 and noise(np.array([[x, y]]), 0.33, 31)[0] > -0.12, 0.42)
    for i, (x, y) in enumerate(small):
        r = rnd.uniform(0.13, 0.36) * (1.3 if y < -5 else 1)
        c, gl, v = (BLUE, VIO, TEAL, TEAL, BLUE)[rnd.integers(0, 5)]
        build.mushroom(s, g, (x, y, float(height(x, y))), r, r * rnd.uniform(1.7, 2.6), c, gl, i, (rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1)), rnd.uniform(0.6, 0.85), 6)
        if i % 5 == 0:
            lt.append(((x, y, float(height(x, y)) + r * 1.5), 9, v, 2.8))
    put(s, "caps", build.cap_material())
    kit.no_shadow(put(g, "gills", build.glow_material("gills", power=1.25, use_col=True)))
    for p, w, v, reach in lt:
        kit.lamp(p, w, v, 0.4, reach)
    # Old trunks, roots, hanging vines with lit seeds.
    w = Soup()
    bark = (srgb(0x16304E), srgb(0x3C6E8A))
    trunks = [(-8.4, 0.6, 1.0), (9.8, 2.6, 1.15), (-3.6, 6.2, 0.85), (1.9, 9.8, 0.9), (6.6, 10.6, 1.0), (-8.6, 13, 1.3), (-13.5, 5, 1.4), (15, 8, 1.4), (-0.6, 17, 1.3), (9.5, 18, 1.4), (-14, 19, 1.5), (4.6, 23, 1.5)] + [(rnd.uniform(-28, 28), rnd.uniform(20, 46), rnd.uniform(0.9, 1.6)) for _ in range(22)]
    seeds = Soup()
    for i, (x, y, r) in enumerate(trunks):
        z = float(height(x, y))
        a = rnd.uniform(0, 6)
        pts = plants.curve((x, y, z - 0.4), (x + math.cos(a) * 1.1, y + math.sin(a) * 1.1, z + 17), (math.sin(a) * 1.0, math.cos(a) * 0.8, 8), 18)
        plants.tube(w, pts, r * np.linspace(1.0, 0.62, 18), bark, 26, flare=1.3, lump=0.2, seed=i, tip=False, moss=srgb(0x2FA07A))
        for k in range(6):
            b = k * math.tau / 6 + rnd.uniform(-0.3, 0.3)
            e = np.array([x + math.cos(b) * r * 3.0, y + math.sin(b) * r * 3.0])
            plants.tube(w, plants.curve((x + math.cos(b) * r * 0.8, y + math.sin(b) * r * 0.8, z + r * 1.1), (e[0], e[1], float(height(*e)) - 0.15), (math.cos(b) * r * 0.9, math.sin(b) * r * 0.9, -r * 0.2), 9), r * np.linspace(0.36, 0.07, 9), bark, 9, lump=0.15, seed=i + k, moss=srgb(0x2FA07A))
        for k in range(3):
            b = rnd.uniform(0, 6.28)
            h0 = z + rnd.uniform(6.0, 10)
            plants.tube(w, plants.curve((x, y, h0), (x + math.cos(b) * 5, y + math.sin(b) * 5, h0 + rnd.uniform(1, 3)), (math.cos(b) * 1.5, math.sin(b) * 1.5, 2), 9), r * np.linspace(0.42, 0.1, 9), bark, 9, seed=k)
    for i in range(46):
        x, y = rnd.uniform(-7, 8.5), rnd.uniform(-5.5, 9)
        z1, z0 = 9.5, rnd.uniform(3.1, 6.0)
        p = np.array([(x + 0.06 * math.sin(q * 5 + i), y, z1 + (z0 - z1) * q) for q in np.linspace(0, 1, 12)])
        plants.tube(w, p, np.full(12, 0.012), bark, 4, lump=0, tip=False)
        for q in range(4):
            c = p[11 - q * 2]
            build.lathe(seeds, [(0, -0.16), (0.045, -0.07), (0.055, 0.0), (0.0, 0.11)], 6, (1, 1, 1), c + np.array([0, 0, -0.08]), False)
    for i, (x, y, r) in enumerate(((0.1, -6.3, 0.42), (3.5, -5.6, 0.6), (3.0, -1.2, 0.5), (0.6, 0.4, 0.45), (-0.4, -4.2, 0.3), (4.3, 2.4, 0.7), (1.2, 5.6, 0.6), (-6.0, -4.6, 0.8), (7.2, -4.6, 0.9))):
        stone.rock(w, 70 + i, (r, r * 0.8, r * 0.6), (x, y, float(height(x, y)) + r * 0.1), i, (srgb(0x2A4A72), srgb(0x5784A0), srgb(0xA6D6DA)), moss=srgb(0x35B08E), moss_at=0.5)
    for i in range(220):
        y = rnd.uniform(-9.4, 10)
        x = 1.9 + 1.7 * math.sin(y * 0.3 + 0.7) - 0.05 * y + rnd.uniform(-1.9, 1.9)
        r = rnd.uniform(0.05, 0.17)
        stone.rock(w, 200 + i % 9, (r, r * 0.8, r * 0.5), (x, y, float(height(x, y))), i, (srgb(0x3A6A8E), srgb(0x7FB4BE), srgb(0xD0F0EA)), level=2, moss=None)
    put(w, "wood", painted("oldwood", 0.45, 1.8, rim=0.5, ao_dist=2, spec=0.15))
    kit.no_shadow(put(seeds, "seeds", kit.flat_glow("seeds", 0x8CFFF0, 1.5)))
    look_ = dict(plants.LOOKS)
    plants.LOOKS["mystic"] = ("willow", (0x0E3E60, 0x1C7A86, 0x55D6B8))
    cr = plants.Crown([((rnd.uniform(-14, 14), rnd.uniform(-1, 22), rnd.uniform(9.4, 12.4)), (3.2, 3.2, 1.7)) for _ in range(20)], plants.LOOKS["mystic"][1], 3)
    a, b = cr.fill(2.4, 0.95, droop=1)
    kit.no_shadow(place(a.mesh("canopy"), plants.material_leaves("willow")))
    kit.no_shadow(place(b.mesh("canopy2"), plants.material_leaves("willow")))
    fern(rnd, height, brook, many(170))

    def mask(x, y):
        return smooth(brook(x, y), 0.12, 0.6)

    plants.meadow(eye, (0, 4), height, ground, count=many(300000), tall=0.2, mask=mask, far=34, tip=(1.2, 1.35, 1.5), near=0.7)
    fl = np.array(scatter(rnd, many(1500), (-10, 11, -8.6, 9), lambda x, y: brook(x, y) > 0.4 and noise(np.array([[x, y]]), 0.4, 8)[0] > 0.0, 0.09))
    plants.flowers(fl, height, (0xFF9CE0, 0xB8FFF0, 0xE8D0FF), 0.055, 0.3)
    k = many(260)
    sky.motes(np.stack([rnd.uniform(-8, 9, k), rnd.uniform(-7.5, 14, k), rnd.uniform(0.3, 5.5, k)], 1), 0.008 + 0.022 * rnd.random(k) ** 3, 0xFFF0B8, 4)
    sky.motes(np.stack([rnd.uniform(-8, 9, k), rnd.uniform(-7.5, 14, k), rnd.uniform(0.2, 5.5, k)], 1), 0.006 + 0.016 * rnd.random(k) ** 3, 0x9CFFF2, 4)
    camera(eye, look, 24, focus=9, fstop=1.4)
    return dict(exposure=1.12, bloom=0.8, threshold=0.62, saturation=1.1, lift=(0.0, 0.012, 0.03), vignette=0.3)


def fern(rnd, height, avoid, n):
    pts = scatter(rnd, n, (-10, 11, -8, 12), lambda x, y: avoid(x, y) > 0.3, 0.5)
    at, face, size, col, nor, spin = [], [], [], [], [], []
    for x, y in pts:
        z = float(height(x, y))
        for k in range(3):
            a = rnd.uniform(0, 6.28)
            f = plants.unit(np.array([math.cos(a), math.sin(a), 0.35]))
            q = rnd.uniform(0.26, 0.5)
            at.append((x, y, z + q * 0.86))
            face.append(f)
            spin.append((0, 0, 1))
            size.append(q)
            nor.append(plants.unit(f * 0.3 + np.array([0, 0, 1])))
            col.append([*(np.array(srgb(0x2FB59A)) * rnd.uniform(0.7, 1.2)), 0.9])
    s = Soup()
    plants.cards(s, np.array(at), np.array(face), np.array(size), np.array(col, np.float32), np.array(nor), rnd, spin=np.array(spin, float))
    kit.no_shadow(place(s.mesh("fern"), plants.material_leaves("fern")))


# ================================================================ cool


def aurora():
    m = Mood(sun_dir=(-0.5, -0.32, 0.6), sun=0xCFE4FF, sun_power=0.86, shade=0x4668B8, bounce=0x58A8D8, bounce_power=0.28, lamp=0xFFB066, lamp2=0x4DE8FF, zenith=0x070E3E, sky=0x122C78, horizon=0x3A8CC0,
             haze=0x3F78BE, haze_sun=0x8FC4F0, haze_far=300, haze_start=18, haze_low=0.0015, haze_low_height=4, cirrus=0, stars=1.0, glow=0, cloud=(0x23408E, 0x4B78C0, 0xA8D4F2),
             water=0.0, water_body=0x0B3F86, water_clear=3.6, caustic=0.35)
    kit.fresh(m)
    eye, look = (-0.6, -13.0, 2.2), (0.3, 14, 5.0)

    def lake(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        return np.hypot((x - 0.5) / 1.75, (y - 7) / 1.35) - 11.0 + 2.6 * fbm(p, 0.13, 3, 4) + 0.6 * noise(p, 0.6, 5)

    def height(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        p = np.stack([x, y], -1)
        h = 0.55 + 0.55 * fbm(p, 0.12, 3, 7) + 0.35 * np.abs(noise(p, 0.21, 9)) + 6 * smooth(np.abs(x), 20, 48) + 5 * smooth(y, 28, 70)
        h = np.where(np.hypot(x - 0.5, y - 26) < 9, np.maximum(h, 0.8), h)
        q = lake(x, y)
        return np.where(q < 3.0, -1.6 * smooth(q, 0.2, -5) - 0.12 + (h + 0.12) * smooth(q, -0.1, 3.0), h)

    snow = srgb(0xF1F6FF)

    def ground(x, y, *a):
        p = np.stack([x, y], -1)
        c = np.array(snow) * (0.95 + 0.07 * fbm(p, 0.3, 3, 3))[..., None]
        s = smooth(lake(x, y), 0.35, -0.2)[..., None]
        bed = np.array(srgb(0x6E93B8)) * (0.72 + 0.5 * fbm(p, 0.9, 3, 4))[..., None]
        return c * (1 - s) + bed * s

    stone.land("land", -70, 70, -18, 110, height, ground, 780)
    sky.dome()
    sky.water(-26, 26, -10, 26, lambda x, y: -height(x, y), 460, ripple=0.012, foam=0xEAF6FF, foam_width=0.12, sparkle=0.4)
    rnd = np.random.default_rng(12)
    # Pans of ice adrift, their sides showing blue under the water line.
    ice = Soup()
    for i, (x, y) in enumerate(scatter(rnd, 46, (-19, 20, -5, 20), lambda x, y: lake(x, y) < -0.7 and not (abs(x) < 2.4 and y < 9), 1.75)):
        k = 26
        a = np.linspace(0, math.tau, k, endpoint=False)
        r = rnd.uniform(0.5, 1.5) * (1 + 0.28 * noise(np.stack([np.cos(a) * 1.7 + i, np.sin(a) * 1.7], 1), 1.0, i))
        r = np.round(r * 6) / 6 * 0.5 + r * 0.5
        rings = [(0.0, 0.085, 1.0), (0.9, 0.08, 1.0), (1.0, 0.05, 0.92), (0.99, -0.03, 0.6), (0.9, -0.2, 0.45)]
        v = np.concatenate([np.stack([x + np.cos(a) * r * q * 1.2, y + np.sin(a) * r * q, np.full(k, h)], 1) for q, h, _ in rings])
        f = stone.grid_faces(k, 5, True)[:, ::-1]
        c = np.repeat(np.array([np.array(srgb(0xEAF5FF)) * t if t > 0.8 else np.array(srgb(0x7FD0F5)) * t * 1.4 for _, _, t in rings]), k, 0)
        ice.add(v, f, c, n=stone.normals(v, f))
    put(ice, "ice", painted("ice", 0.08, 3, spec=0.5, rim=0.4, ao=0.2))
    c = Soup()
    spots = [(-5.9, -3.6, 1.05), (6.8, -2.0, 1.25), (-3.4, -7.9, 0.5), (4.1, -8.0, 0.62), (-10.8, 4.5, 1.2), (11.6, 6.4, 1.35), (-5.4, 19.8, 0.9), (6.6, 20.2, 0.9), (-15.5, 11, 1.4), (17, 13, 1.3)]
    for i, (x, y, k) in enumerate(spots):
        z = float(height(x, y))
        build.crystals(c, (x, y, max(z, -0.1)), k * 1.35, i + 3, 10)
        kit.lamp((x, y, max(z, 0) + 1.5 * k), 55 * k * k, True, 0.5, 9 * k)
    kit.no_shadow(put(c, "crystals", build.crystal_material(0.28)))
    # The ring: open at the top like the Crownless Arch, nine rays, three stones of light.
    s, g = Soup(), Soup()
    cx, cy, cz, R = 0.5, 25.5, 6.6, 5.2
    seg = 30
    for i in range(seg):
        a = -math.pi / 2 + (i + 0.5) / seg * math.tau
        if abs(((a - math.pi / 2 + math.pi) % math.tau) - math.pi) < 0.34:
            continue
        for rr, th, dp, col in ((R + 0.55, 1.1, 1.5, srgb(0x6F86BC)), (R + 1.2, 0.34, 1.8, srgb(0xA9BEE6))):
            build.block(s, (cx + math.cos(a) * rr, cy, cz + math.sin(a) * rr), (th, dp, rr * math.tau / seg * 0.965), col, 0, 0.07, tilt=(0, -a), wob=0.05, seed=i)
        if i % 2:
            build.block(g, (cx + math.cos(a) * (R + 0.55), cy - 0.77, cz + math.sin(a) * (R + 0.55)), (0.16, 0.05, 0.66), (1, 1, 1), 0, 0.0, tilt=(0, -a))
    for i in range(9):
        a = math.pi / 2 + 0.52 + i * (math.tau - 1.04) / 8
        build.block(s, (cx + math.cos(a) * (R + 2.0), cy, cz + math.sin(a) * (R + 2.0)), (1.5, 0.5, 0.42), srgb(0xA9BEE6), 0, 0.05, tilt=(0, -a), taper=1)
    for i in range(7):
        build.block(s, (cx, 21.6 - 0.62 * 0 + i * 0.6, 0.25 + i * 0.17), (9.4 - i * 0.55, 0.8, 0.3), srgb(0x9DB0DA), bevel=0.04, seed=i)
    for x, y, h in ((-6.6, 21.5, 5.2), (7.6, 21.3, 4.4), (-9.4, 24.5, 6.4), (10.6, 24.6, 6.0), (-12.4, 20.2, 2.6), (13.6, 19.8, 3.2)):
        z = float(height(x, y))
        build.block(s, (x, y, z + 0.25), (1.7, 1.7, 0.7), srgb(0x8EA3D2), 0.2 * x, 0.08)
        build.lathe(s, [(0.62, 0.5), (0.56, h * 0.5), (0.5, h)], 14, srgb(0x9DB0DA), (x, y, z), False)
        build.block(s, (x, y, z + h + 0.2), (1.6, 1.6, 0.42), srgb(0xA9BEE6), 0.2 * x, 0.08)
        build.block(s, (x, y, z + h + 0.46), (1.5, 1.5, 0.18), srgb(0xFFFFFF), 0.2 * x, 0.08)
    ps = Soup()
    k = 64
    a = np.linspace(0, math.tau, k, endpoint=False)
    q = np.linspace(0, 1, 16)
    A, Q = np.meshgrid(a, q)
    v = np.stack([cx + np.cos(A) * Q * R, np.full_like(A, cy + 0.1), cz + np.sin(A) * Q * R], -1).reshape(-1, 3)
    ps.add(v, stone.grid_faces(k, 16, True), np.stack([np.cos(A) * 0.5 + 0.5, np.sin(A) * 0.5 + 0.5, Q], -1).reshape(-1, 3), np.stack([np.cos(A) * Q, np.sin(A) * Q], -1).reshape(-1, 2), np.tile([0, -1.0, 0], (len(v), 1)))
    kit.no_shadow(put(ps, "portal", portal_material()))
    kit.lamp((cx, cy - 3.5, cz), 1300, True, 2.0, 26)
    for i, (x, y, r) in enumerate(((9.6, -5.4, 1.5), (-9.0, -6.4, 1.3), (12.5, 0.6, 1.8), (-13.5, -0.4, 1.9), (3.4, 21.0, 0.7), (-3.6, 20.6, 0.8), (7.4, -7.4, 0.6))):
        stone.rock(s, 20 + i, (r, r * 0.85, r * 0.66), (x, y, float(height(x, y)) + r * 0.1), i, (srgb(0x2F3F7E), srgb(0x5F78B4), srgb(0xB4CBEE)), moss=snow, moss_at=0.36)
    put(s, "ring", painted("ringstone", 0.24, 2.6, rim=0.45, ao_dist=2))
    kit.no_shadow(put(g, "runes", kit.flat_glow("runes", 0x7CF5FF, 2.2)))
    T = [plants.conifer("n%d" % i, h, sp, 30 + i, (0x123064, 0x23568C, 0x4F93B8), sn, t) for i, (h, sp, sn, t) in enumerate(((11.5, 3.3, 0.95, 19), (9.5, 2.8, 0.92, 16), (13, 3.2, 0.88, 20), (7, 2.3, 0.96, 13)))]
    for c_, x, y, k in ((0, -13.5, -4.0, 1.1), (2, 15.4, -4.2, 1.1), (1, -18, 1.5, 1.2), (1, 20, 2, 1.2), (3, -11.2, -8.4, 0.75), (3, 11.6, -9.4, 0.7), (0, -21, 9, 1.1), (0, 23, 10, 1.15)):
        instance(T[c_], (x, y, float(height(x, y)) - 0.1), x, k)
    for x, y in scatter(rnd, 190, (-62, 62, 8, 100), lambda x, y: lake(x, y) > 3.5 and (abs(x - 0.5) > 13 + (y - 20) * 0.32 or y > 88), 2.6):
        instance(T[rnd.integers(0, 4)], (x, y, float(height(x, y)) - 0.1), rnd.uniform(0, 6), rnd.uniform(0.75, 1.25))
    stone.range_("ice-alps", 900, 380, 170, (0, 300, 4), 21, 480, [(0.02, 0.0, 1.0, 0.13), (-0.2, 0.05, 0.85, 0.15), (0.24, 0.03, 0.9, 0.15), (-0.42, 0, 0.8, 0.12), (0.42, 0, 0.8, 0.12)], 0.36, (srgb(0x22428C), srgb(0x4470BE), srgb(0x86B4E6)), srgb(0xEDF6FF))
    sky.aurora(eye, [(-14, 13, 62, 24, 7.0, 1.0), (22, 19, 66, 26, 5.2, 0.75), (4, 31, 80, 20, 6.0, 0.4)], power=0.42)
    n = many(700)
    d = 1.2 + 26 * rnd.random(n)
    a = rnd.uniform(-0.75, 0.75, n)
    sky.motes(np.stack([eye[0] + np.sin(a) * d, eye[1] + np.cos(a) * d, np.maximum(0.1, eye[2] + rnd.uniform(-0.3, 0.6, n) * d)], 1), (0.006 + 0.012 * rnd.random(n)) * (1 + d * 0.035), 0xEAF6FF, 0.95, "snow")
    camera(eye, look, 23, focus=20, fstop=1.4)
    return dict(exposure=1.08, bloom=0.62, threshold=0.7, saturation=1.08, lift=(0.0, 0.006, 0.03), vignette=0.26)


def portal_material():
    def build_(g, out):
        x, y, _ = g.xyz(g.uv())
        r = (x * x + y * y) ** 0.5
        an = g.math("ARCTAN2", y, x)
        sw = an * 3.0 + r * 7.0
        n = g.noise(g.join(sw.sin() * r * 1.6, g.math("COSINE", sw) * r * 1.6, r * 2.0), 1.3, 5.0, 0.8)
        k = n.step(0.36, 0.66)
        core = r.step(0.34, 0.0)
        col = g.mix(srgb(0x0A3FA8), srgb(0x36E0D0), k)
        col = g.mix(col, srgb(0xD9FFFA), (n.step(0.6, 0.78) * 0.7).max(core))
        col = g.add(col, g.scale(srgb(0x7CF5FF), r.step(0.86, 1.0) * 0.9))
        kit.surface(g, out, g.scale(col, 1.05), 0.6 + k * 0.35)

    return kit.material("portal", build_, alpha=True)


if __name__ == "__main__":
    name = sys.argv[sys.argv.index("--") + 1]
    kit.render(name, globals()[name]())
