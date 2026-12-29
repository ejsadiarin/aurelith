"""Painted textures of the anime world: python3 textures.py [--out dir]

Sprays (leaf cards), RGBA: R tone of each leaf, G light half of the leaf,
B a random number per leaf, A cover. The colour comes from the tree, so one
spray serves every season. Everything is drawn from a seed; nothing is
downloaded.
"""
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(HERE, "..", "..", "textures", "world")
N = 512
SS = 3


def rot(pts, a, x, y, s):
    c, k = math.cos(a), math.sin(a)
    return [(x + (px * c - py * k) * s, y + (px * k + py * c) * s) for px, py in pts]


def blade(width, tip=1.0, n=14):
    """A leaf from its stalk (0,0) along +x to (1,0): both halves."""
    up, down = [], []
    for i in range(n + 1):
        t = i / n
        w = width * math.sin(math.pi * t ** (0.72 * tip)) ** 0.9
        up.append((t, -w))
        down.append((t, w))
    return up, down


def leaf(d, x, y, a, s, tone, rnd, shape):
    up, down = shape
    seed = rnd.randrange(256)
    d.polygon(rot(up + down[::-1], a, x, y, s), fill=(int(tone * 0.86), 40, seed, 255))
    d.polygon(rot(up + [(1, 0), (0, 0)], a, x, y, s), fill=(tone, 200, seed, 255))
    d.line(rot([(0.04, 0), (0.9, 0)], a, x, y, s), fill=(min(255, tone + 14), 255, seed, 255), width=max(1, int(s * 0.022)))


def spray(paint, seed):
    rnd = random.Random(seed)
    im = Image.new("RGBA", (N * SS, N * SS), (150, 90, 128, 0))
    paint(ImageDraw.Draw(im), rnd, N * SS)
    im = im.resize((N, N), Image.LANCZOS)
    return bleed(im)


def bleed(im):
    """Carry colour out under the transparent rim, so mip levels don't darken."""
    a = np.asarray(im).astype(np.float32)
    rgb, al = a[..., :3] * (a[..., 3:] / 255), a[..., 3:] / 255
    for r in (2, 6, 18, 60):
        b = np.asarray(Image.fromarray(np.uint8(np.clip(rgb, 0, 255))).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)
        w = np.asarray(Image.fromarray(np.uint8(al[..., 0] * 255)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)[..., None] / 255
        fill = b / np.maximum(w, 0.004)
        hole = al < 0.98
        rgb = np.where(hole, rgb + fill * (1 - al) * (w > 0.004), rgb)
        al = np.where(hole, np.maximum(al, np.clip(w * 60, 0, 1)), al)
    return Image.fromarray(np.dstack([np.uint8(np.clip(rgb, 0, 255)), np.asarray(im)[..., 3]]), "RGBA")


def ring_points(rnd, n, size, inner=0.0, outer=0.86):
    """Outer leaves first, so the middle of the spray lies on top."""
    pts = []
    for i in range(n):
        r = outer * math.sqrt(1 - (i + 0.5) / n) * (1 - inner) + inner * outer
        a = i * 2.39996 + rnd.uniform(-0.3, 0.3)
        pts.append((size / 2 + math.cos(a) * r * size / 2, size / 2 + math.sin(a) * r * size / 2, a, r))
    return pts


def broadleaf(d, rnd, n):
    """Many small leaves in little heaps, so a crown reads as mass and only its rim as leaves (#232)."""
    shape = blade(0.3, 0.92)
    for x, y, a, r in ring_points(rnd, 150, n, 0, 0.8):
        s = n * rnd.uniform(0.085, 0.125)
        leaf(d, x - math.cos(a) * s * 0.3, y - math.sin(a) * s * 0.3, a + rnd.uniform(-1.0, 1.0), s, int(214 - 60 * r + rnd.uniform(-20, 20)), rnd, shape)


def blossom(d, rnd, n):
    """Heads of five-petalled cherry flowers."""
    for x, y, a, r in ring_points(rnd, 34, n, 0, 0.78):
        s = n * rnd.uniform(0.062, 0.088)
        tone = 238 - 60 * r + rnd.uniform(-18, 14)
        turn, seed = rnd.uniform(0, 6.28), rnd.randrange(256)
        sq = rnd.uniform(0.62, 1.0)
        for k in range(5):
            t = turn + k * math.tau / 5
            petal = [(0.05, 0)] + [(0.2 + 0.8 * i / 8, -0.36 * math.sin(math.pi * (i / 8) ** 0.8)) for i in range(1, 8)] + [(0.96, -0.1), (0.86, 0), (0.96, 0.1)] + [
                (0.2 + 0.8 * i / 8, 0.36 * math.sin(math.pi * (i / 8) ** 0.8)) for i in range(7, 0, -1)]
            pts = [(x + (px - x), y + (py - y) * sq) for px, py in rot(petal, t, x, y, s)]
            d.polygon(pts, fill=(int(tone - 14 * (k % 2)), 210 if k % 2 else 130, seed, 255))
        q = s * 0.2
        d.ellipse([x - q, y - q * sq, x + q, y + q * sq], fill=(120, 20, seed, 255))


def maple(d, rnd, n):
    tips = [(-2.2, 0.55), (-1.15, 0.86), (0, 1.0), (1.15, 0.86), (2.2, 0.55)]
    out = [(-0.12, 0.0)]
    for i, (a, r) in enumerate(tips):
        out.append((math.cos(a - 0.2) * r * 0.62, math.sin(a - 0.2) * r * 0.62))
        out.append((math.cos(a) * r, math.sin(a) * r))
        out.append((math.cos(a + 0.2) * r * 0.62, math.sin(a + 0.2) * r * 0.62))
        if i < 4:
            m = (a + tips[i + 1][0]) / 2
            out.append((math.cos(m) * 0.3, math.sin(m) * 0.3))
    for x, y, a, r in ring_points(rnd, 40, n, 0, 0.8):
        s = n * rnd.uniform(0.085, 0.12)
        t = a + rnd.uniform(-0.9, 0.9)
        tone, seed = int(228 - 70 * r + rnd.uniform(-30, 26)), rnd.randrange(256)
        d.polygon(rot(out, t, x, y, s), fill=(int(tone * 0.88), 60, seed, 255))
        d.polygon(rot([p for p in out if p[1] <= 0.01] + [(1, 0)], t, x, y, s), fill=(tone, 210, seed, 255))


def pine(d, rnd, n):
    """A bough seen from above: a stem along +y with needles sweeping out."""
    for b in range(9):
        t = b / 8
        y = n * (0.93 - 0.8 * t)
        for side in (-1, 1):
            reach = n * 0.44 * (1 - t * 0.78)
            a0 = -math.pi / 2 + side * rnd.uniform(0.82, 1.05)
            for k in range(26):
                u = k / 25
                x0 = n / 2 + math.cos(a0) * reach * u
                y0 = y + math.sin(a0) * reach * u
                tone, seed = int(130 + 95 * u + rnd.uniform(-22, 22)), rnd.randrange(256)
                for q in (-1, 1):
                    a = a0 + q * rnd.uniform(0.35, 0.8)
                    s = n * rnd.uniform(0.055, 0.085)
                    d.line([(x0, y0), (x0 + math.cos(a) * s, y0 + math.sin(a) * s)], fill=(tone, 200 if q < 0 else 70, seed, 255), width=int(n * 0.0085))


def willow(d, rnd, n):
    """Hanging fronds."""
    shape = blade(0.13, 1.0)
    for i in range(17):
        x = n * (0.08 + 0.84 * i / 16) + rnd.uniform(-8, 8)
        length = n * rnd.uniform(0.62, 0.95)
        for k in range(24):
            y = n * 0.02 + length * k / 24
            leaf(d, x + math.sin(k * 0.3 + i) * n * 0.008, y, math.pi / 2 + (0.65 if k % 2 else -0.65) + rnd.uniform(-0.2, 0.2), n * 0.07, int(225 - 90 * k / 24 + rnd.uniform(-20, 20)), rnd, shape)


def fern(d, rnd, n):
    shape = blade(0.2, 1.0)
    for f in range(7):
        a0 = -math.pi / 2 + (f - 3) * 0.36
        for k in range(18):
            t = k / 17
            a = a0 + (f - 3) * 0.12 * t * t * 3
            x = n / 2 + math.cos(a) * n * 0.6 * t
            y = n * 0.97 + math.sin(a) * n * 0.86 * t
            for side in (-1, 1):
                leaf(d, x, y, a + side * 1.0, n * 0.11 * (1 - t * 0.8), int(150 + 80 * t + rnd.uniform(-16, 16)), rnd, shape)


def bough(d, rnd, n):
    """#240: a leafy twig from its foot (bottom, middle) to its tip: side shoots, each with pointed leaves left and right."""
    shape = blade(0.23, 0.95)
    shoots = [(0.0, 0.0, 0.82)]
    for i, (t, long) in enumerate(((0.12, 0.44), (0.28, 0.5), (0.45, 0.42), (0.62, 0.28))):
        for side in (-1, 1):
            shoots.append((t + 0.05 * (side > 0) + rnd.uniform(-0.02, 0.02), side * rnd.uniform(0.72, 1.0), long * rnd.uniform(0.85, 1.1)))
    lines, leaves = [], []
    for t0, turn, long in shoots:
        x, y = n * (0.5 + 0.02 * math.sin(t0 * 9)), n * (0.97 - 0.93 * t0)
        a = -math.pi / 2 + turn
        count = max(3, int(long * 11))
        px, py = x, y
        for k in range(1, count + 1):
            u = k / count
            # Shoots bend back toward the tip of the twig.
            b = a - turn * 0.35 * u
            qx, qy = px + math.cos(b) * n * long / count * 0.98, py + math.sin(b) * n * long / count * 0.98
            lines.append((px, py, qx, qy, max(2, int(n * 0.009 * (1 - u * 0.7)))))
            s = n * rnd.uniform(0.115, 0.155) * (1 - 0.25 * u)
            for side in (-1, 1):
                if rnd.random() < 0.93:
                    leaves.append((u + (0.4 if turn == 0 else 0), qx, qy, b + side * rnd.uniform(0.55, 1.05), s, int(150 + 70 * u + rnd.uniform(-34, 30))))
            if k == count:
                leaves.append((1.4, qx, qy, b, s * 1.05, int(225 + rnd.uniform(-20, 20))))
            px, py = qx, qy
    for x0, y0, x1, y1, w in lines:
        d.line([(x0, y0), (x1, y1)], fill=(64, 20, 128, 255), width=w)
    for _, x, y, a, s, tone in sorted(leaves, key=lambda q: q[0]):
        leaf(d, x, y, a, s, tone, rnd, shape)


def flowers(d, rnd, n):
    """Four flower heads for the meadow: star, daisy, bell, cup (one per quarter)."""
    h = n / 2
    for q, (petals, width, length) in enumerate(((5, 0.27, 0.92), (11, 0.13, 0.95), (6, 0.34, 0.8), (4, 0.42, 0.85))):
        cx, cy = h * (0.5 + q % 2), h * (0.5 + q // 2)
        for layer in range(2):
            for k in range(petals):
                a = (k + layer * 0.5) * math.tau / petals
                up, down = blade(width * (1 - layer * 0.25), 0.85)
                s = h * 0.46 * length * (1 - layer * 0.3)
                d.polygon(rot(up + down[::-1], a, cx, cy, s), fill=(205 + layer * 40, 110 + 100 * (k % 2), 30, 255))
        r = h * 0.075
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, 255))


# ---------------------------------------------------------------- tiling strokes


def tile_noise(n, cells, seed, octaves=1):
    """Smooth tiling value noise, 0–1."""
    rng = np.random.default_rng(seed)
    out, amp, total = np.zeros((n, n), np.float32), 1.0, 0.0
    cy, cx = cells if isinstance(cells, tuple) else (cells, cells)
    for _ in range(octaves):
        g = rng.random((cy, cx), np.float32)
        ys, xs = np.arange(n) * cy / n, np.arange(n) * cx / n
        y0, x0 = ys.astype(int), xs.astype(int)
        fy, fx = ys - y0, xs - x0
        fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
        y1, x1 = (y0 + 1) % cy, (x0 + 1) % cx
        v = (g[y0][:, x0] * (1 - fx) + g[y0][:, x1] * fx) * (1 - fy) + (g[y1][:, x0] * (1 - fx) + g[y1][:, x1] * fx) * fy
        out += v * amp
        total += amp
        amp *= 0.5
        cy, cx = cy * 2, cx * 2
    return out / total


def strokes(n, count, seed, length, width, angle, spread, spike=0.25, spreadtone=46, blur=0.6):
    """Flat angular strokes laid over one another, wrapping at the edges."""
    rnd = random.Random(seed)
    im = Image.new("L", (n, n), 128)
    for _ in range(count):
        x, y = rnd.uniform(0, n), rnd.uniform(0, n)
        a = angle + rnd.gauss(0, spread)
        ln, w = n * length * rnd.uniform(0.5, 1.4), n * width * rnd.uniform(0.5, 1.5)
        tone = int(np.clip(rnd.gauss(128, spreadtone), 8, 247))
        q = lambda v: v * rnd.uniform(1 - spike, 1 + spike)
        shape = [(q(-0.5) * ln, q(-0.3) * w), (q(0.1) * ln, q(-0.5) * w), (q(0.5) * ln, q(-0.2) * w), (q(0.42) * ln, q(0.4) * w), (q(-0.1) * ln, q(0.5) * w), (q(-0.46) * ln, q(0.25) * w)]
        pts = rot(shape, a, 0, 0, 1)
        cover = rnd.randint(130, 235)
        layer = Image.new("L", (n, n), 0)
        dr = ImageDraw.Draw(layer)
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                dr.polygon([(px + x + ox, py + y + oy) for px, py in pts], fill=cover)
        im = Image.composite(Image.new("L", (n, n), tone), im, layer)
    b = np.asarray(im.filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)
    return (b - b.mean()) / 255 + 0.5


def main():
    os.makedirs(OUT, exist_ok=True)
    kinds = [broadleaf, blossom, maple, pine, willow, fern, flowers, bough]
    atlas = Image.new("RGBA", (N * 4, N * 2), (150, 90, 128, 0))
    for i, k in enumerate(kinds):
        s = spray(k, 11 + i * 7)
        s.save(os.path.join(OUT, f"spray_{k.__name__}.png"))
        atlas.paste(s, ((i % 4) * N, (i // 4) * N))
    atlas.save(os.path.join(OUT, "sprays.png"))
    n = 1024
    # Rock: hewn upright shards, dry-brush streaks, level beds.
    up = math.pi / 2
    broad = strokes(n, 520, 3, 0.26, 0.075, up, 0.16, 0.35, 52)
    fine = strokes(n, 2600, 4, 0.085, 0.007, up, 0.1, 0.3, 50)
    beds = strokes(n, 420, 5, 0.3, 0.013, 0.0, 0.05, 0.4, 52)
    wash = tile_noise(n, 4, 6, 4)
    Image.fromarray(np.uint8(np.clip(np.dstack([broad, fine, beds, wash]), 0, 1) * 255), "RGBA").save(os.path.join(OUT, "strokes.png"))


main()
