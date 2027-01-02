"""The magical forest's leaves (#299): python3 deepwood_cards.py <out.png>

One atlas of 4 x 4 cells, drawn leaf by leaf. Red: how light a leaf is (0 deep inside, 255 sunlit). Green: 255 petal, 0 leaf.
Blue: a number of each leaf's own, for its hue. Alpha: cover. Colours come from the plant (src/world/anime/leafage.ts).
Every cell grows from the middle of its lower edge upward, but the twig, which fills its cell.
"""
import math
import random
import sys

import cairo
import numpy as np
from PIL import Image, ImageFilter

N = 512
SS = 2
CELLS = ["fern", "fir", "twig", "maple", "plume", "lupin", "vine", "seed", "ivy", "daisy", "plume2", "fir2", "frond", "sedge", "twig2", "sprig"]


class Pen:
    def __init__(self, seed):
        self.s = cairo.ImageSurface(cairo.FORMAT_ARGB32, N * SS, N * SS)
        self.c = cairo.Context(self.s)
        self.c.scale(N * SS, -N * SS)
        self.c.translate(0, -1)
        self.r = random.Random(seed)
        self.c.set_line_cap(cairo.LINE_CAP_ROUND)

    def ink(self, tone, petal=0.0, own=None):
        # cairo counts red, green, blue; kept as numbers, never as a colour.
        self.c.set_source_rgba(min(1, max(0, tone)), petal, self.r.random() if own is None else own, 1)

    def line(self, pts, w0, w1, tone, petal=0.0):
        own = 0.5
        for i in range(len(pts) - 1):
            t = i / max(1, len(pts) - 2)
            self.c.set_line_width(w0 + (w1 - w0) * t)
            self.ink(tone, petal, own)
            self.c.move_to(*pts[i])
            self.c.line_to(*pts[i + 1])
            self.c.stroke()

    def leaf(self, x, y, a, long, wide, tone, petal=0.0, tip=0.62, rib=True, droop=0.0):
        """A leaf from (x, y) along angle `a`: two halves, the one toward the light paler, a rib between."""
        c, own = self.c, self.r.random()
        for side, k in ((1, 1.0), (-1, 0.8)):
            c.save()
            c.translate(x, y)
            c.rotate(a)
            self.ink(tone * k, petal, own)
            c.move_to(0, 0)
            c.curve_to(long * 0.22, side * wide * 0.62, long * tip, side * wide * 0.6 - droop * long, long, -droop * long)
            c.curve_to(long * 0.66, -droop * long * 0.5, long * 0.33, 0, 0, 0)
            c.fill()
            c.restore()
        if rib:
            c.save()
            c.translate(x, y)
            c.rotate(a)
            self.ink(min(1, tone * 1.18 + 0.04), petal, own)
            c.set_line_width(wide * 0.07)
            c.move_to(0, 0)
            c.curve_to(long * 0.33, 0, long * 0.66, -droop * long * 0.5, long * 0.92, -droop * long * 0.95)
            c.stroke()
            c.restore()

    def done(self):
        a = np.frombuffer(self.s.get_data(), np.uint8).reshape(N * SS, N * SS, 4)[:, :, [2, 1, 0, 3]].astype(np.float32)
        al = a[:, :, 3:] / 255
        rgb = np.where(al > 0, a[:, :, :3] / np.maximum(al, 1e-3), 0)
        im = Image.fromarray(np.concatenate([np.clip(rgb, 0, 255), a[:, :, 3:]], 2).astype(np.uint8), "RGBA")
        return im


def bend(x0, y0, a0, a1, long, n=24):
    """Points from (x0, y0) turning from angle a0 to a1."""
    pts, x, y = [(x0, y0)], x0, y0
    for i in range(n):
        a = a0 + (a1 - a0) * (i / (n - 1)) ** 1.2
        x += math.cos(a) * long / n
        y += math.sin(a) * long / n
        pts.append((x, y))
    return pts


def fern(p, teeth=True, n=34):
    """One frond, straight up: pinnae left and right, each cut into small teeth."""
    r = p.r
    stem = bend(0.5, 0.0, math.pi / 2 + 0.03, math.pi / 2 - 0.05, 0.93, 60)
    for i in range(n):
        t = 0.1 + 0.89 * (i / (n - 1)) ** 0.94
        k = t * 60
        x, y = stem[min(60, int(k))]
        long = 0.3 * min(1, (t + 0.06) / 0.3) ** 0.6 * (1 - t) ** 0.62 * (1 - 0.1 * r.random()) + 0.01
        for side in (-1, 1):
            a = math.pi / 2 - side * (1.3 - 0.4 * t) + r.uniform(-0.05, 0.05)
            tone = 0.46 + 0.34 * t + r.uniform(-0.1, 0.1) + (0.08 if side < 0 else 0)
            m = max(4, int(long * 40)) if teeth else 1
            if not teeth:
                p.leaf(x, y, a, long, 0.044, tone, droop=0.1)
                continue
            for j in range(m):
                u = (j + 0.4) / m
                px, py = x + math.cos(a) * long * u, y + math.sin(a) * long * u - 0.05 * long * u * u
                for s2 in (-1, 1):
                    p.leaf(px, py, a - s2 * (0.95 - 0.35 * u), 0.034 * (1 - 0.72 * u) + 0.006, 0.019 * (1 - 0.6 * u) + 0.004, tone * (0.86 + 0.22 * u) * (1 if s2 > 0 else 0.9), rib=False)
            p.c.set_line_width(0.0026)
            p.ink(tone * 0.8)
            p.c.move_to(x, y)
            p.c.line_to(x + math.cos(a) * long, y + math.sin(a) * long - 0.05 * long)
            p.c.stroke()
    p.line(stem, 0.011, 0.002, 0.42)


def fir(p, seed_twigs=10, hang=0.5):
    """A hanging fan: a limb up the middle of the cell, side twigs combed forward, needles on all of them, tips lit."""
    r = p.r
    limb = bend(0.5, 0.0, math.pi / 2 + 0.05, math.pi / 2 - 0.04, 0.9, 40)
    p.line(limb, 0.016, 0.004, 0.2)

    def needles(pts, long, tone, dense=2):
        n = len(pts)
        for i in range(1, n):
            t = i / (n - 1)
            (x0, y0), (x, y) = pts[i - 1], pts[i]
            a = math.atan2(y - y0, x - x0)
            for q in range(dense):
                f = q / dense
                qx, qy = x0 + (x - x0) * f, y0 + (y - y0) * f
                for side in (-1, 1):
                    b = a + side * r.uniform(0.5, 0.86)
                    l = long * (1 - 0.45 * t) * r.uniform(0.75, 1.15)
                    p.c.set_line_width(0.0052 * r.uniform(0.75, 1.2))
                    p.ink(tone + 0.36 * t ** 1.5 + r.uniform(-0.09, 0.09))
                    p.c.move_to(qx, qy)
                    p.c.line_to(qx + math.cos(b) * l, qy + math.sin(b) * l)
                    p.c.stroke()

    for layer in (0, 1):
        for i in range(seed_twigs):
            t = (i + 0.35 + 0.5 * layer) / seed_twigs
            if t > 0.98:
                continue
            x, y = limb[int(t * 40)]
            for side in (-1, 1):
                long = (0.5 * (1 - t) ** 0.8 + 0.04) * r.uniform(0.62, 1.08) * (1 if layer else 0.9)
                a = math.pi / 2 - side * r.uniform(0.72, 0.98)
                tw = bend(x, y, a, a - side * hang * r.uniform(0.3, 1.0), long, 22)
                p.line(tw, 0.006, 0.0015, 0.22)
                needles(tw, 0.032, 0.18 + 0.22 * layer)
                for j in (7, 12, 16):
                    tx, ty = tw[j]
                    ta = math.atan2(tw[j + 1][1] - ty, tw[j + 1][0] - tx)
                    for s2 in (-1, 1):
                        needles(bend(tx, ty, ta + s2 * 0.62, ta + s2 * 0.4, long * 0.3 * (1.15 - j / 22), 9), 0.024, 0.24 + 0.24 * layer)
        needles(limb[10:], 0.035, 0.3)


def twig(p, n=46, long=0.17, wide=0.105, ragged=0.5, maple=False):
    """A leafy spray filling the cell from below: forked wood, leaves in three layers, the top ones lit."""
    r = p.r
    ends = []
    for k in range(9):
        a = math.pi / 2 + (k - 4) * 0.2 + r.uniform(-0.1, 0.1)
        pts = bend(0.5, 0.02, math.pi / 2 + (k - 4) * 0.1, a, r.uniform(0.62, 0.86) * (1 - 0.05 * abs(k - 4)), 20)
        p.line(pts, 0.009, 0.002, 0.16)
        ends += [(pts[j], a) for j in range(5, 21)]
    spots = []
    for layer in range(3):
        for i in range(n):
            (x, y), a = r.choice(ends)
            spots.append((layer, x + r.gauss(0, 0.05), y + r.gauss(0, 0.05), a + r.gauss(0, 0.75)))
    for layer, x, y, a in spots:
        s = r.uniform(0.75, 1.15)
        lx, ly = x + math.cos(a) * long * s, y + math.sin(a) * long * s
        if not (0.015 < lx < 0.985 and 0.0 < ly < 0.985):
            continue
        tone = (0.26, 0.48, 0.74)[layer] + 0.16 * (y - 0.5) + r.uniform(-0.08, 0.08)
        if maple:
            for q, l in ((0, 1), (0.72, 0.8), (-0.72, 0.8), (1.5, 0.5), (-1.5, 0.5)):
                p.leaf(x, y, a + q, long * s * l, wide * s * 0.62, tone * (1 if q >= 0 else 0.9), rib=q == 0)
        else:
            p.leaf(x, y, a, long * s, wide * s, tone, droop=r.uniform(-0.1, 0.16))


def plume(p, heads=3, fat=1.0):
    """Astilbe: feathery spires, thousands of specks, denser toward their own axis, over cut leaves."""
    r = p.r
    for k in range(7):
        a = math.pi / 2 + (k - 3) * 0.36 + r.uniform(-0.1, 0.1)
        for j in range(3):
            p.leaf(0.5 + (k - 3) * 0.02, 0.0, a + (j - 1) * 0.22, r.uniform(0.24, 0.4), 0.075, 0.3 + 0.16 * j)
    for h in range(heads):
        d = h - (heads - 1) / 2
        top = r.uniform(0.84, 0.97) * (1 - 0.1 * abs(d))
        st = bend(0.5 + d * 0.03, 0.0, math.pi / 2 - d * 0.17, math.pi / 2 - d * 0.03, top, 40)
        p.line(st, 0.008, 0.003, 0.42)
        for i in range(44):
            t = 0.3 + 0.7 * i / 43
            x, y = st[int(t * 39)]
            wide = 0.17 * fat * ((1 - t) / 0.7) ** 0.85 * min(1, (t - 0.27) / 0.08) + 0.004
            for side in (-1, 1):
                a = math.pi / 2 - side * r.uniform(0.5, 1.05)
                l = wide * r.uniform(0.75, 1.3)
                for q in range(15):
                    u = (q + r.random()) / 15
                    px, py = x + math.cos(a) * l * u + r.gauss(0, 0.006), y + math.sin(a) * l * u + r.gauss(0, 0.006)
                    p.ink(0.46 + 0.3 * u + 0.22 * t + r.uniform(-0.15, 0.15), 1.0)
                    p.c.arc(px, py, r.uniform(0.0034, 0.0075), 0, 7)
                    p.c.fill()


def lupin(p):
    r = p.r
    for k in range(11):
        a = math.pi / 2 + (k - 5) * 0.29 + r.uniform(-0.1, 0.1)
        p.leaf(0.5, 0.01, a, r.uniform(0.22, 0.38), 0.05, r.uniform(0.34, 0.6))
    for h, (d, top) in enumerate(((-1, 0.72), (1, 0.8), (0, 0.97))):
        st = bend(0.5 + d * 0.03, 0.0, math.pi / 2 - d * 0.28, math.pi / 2 - d * 0.02, top, 40)
        p.line(st, 0.009, 0.004, 0.4)
        for i in range(27):
            t = 0.36 + 0.64 * i / 26
            x, y = st[int(t * 39)]
            s = 0.052 * (1 - 0.72 * ((t - 0.36) / 0.64)) + 0.008
            for q in (-1, -0.45, 0.4, 1):
                a = math.pi / 2 - q * 1.15
                tone = 0.48 + 0.2 * t + 0.2 * (1 - abs(q)) + r.uniform(-0.1, 0.1)
                p.leaf(x + q * s * 0.3, y, a, s * 1.25, s * 1.05, tone, 1.0, rib=False)


def vine(p, wide=1.0):
    """Hangs: drawn from the top down."""
    r = p.r
    for k in range(5):
        x = 0.5 + (k - 2) * 0.17 * wide
        end = r.uniform(0.02, 0.4) if k != 2 else 0.02
        pts = [(x + 0.03 * math.sin(i * 0.5 + k) + (0.5 - x) * 0.25 * (i / 24) ** 2, 1.0 - (1.0 - end) * i / 24) for i in range(25)]
        p.line(pts, 0.006, 0.002, 0.24)
        for i in range(1, 25):
            x1, y1 = pts[i]
            for side in (-1, 1):
                for _ in range(2):
                    s = r.uniform(0.045, 0.075) * (1 - 0.4 * i / 24)
                    p.leaf(x1, y1 + r.uniform(-0.02, 0.02), -math.pi / 2 + side * r.uniform(0.3, 1.25), s, s * 0.72, 0.34 + 0.34 * r.random() + 0.16 * (1 - i / 24))


def seed(p, blades=26, heads=7):
    """A tussock of long grass with dry seed heads."""
    r = p.r
    for k in range(blades):
        x = 0.5 + r.gauss(0, 0.055)
        d = r.gauss(0, 0.34)
        long = r.uniform(0.5, 0.92)
        pts = bend(x, 0.0, math.pi / 2 - d * 0.35, math.pi / 2 - d * 1.9, long, 16)
        own, tone = r.random(), r.uniform(0.35, 0.8)
        for i in range(16):
            p.c.set_line_width(0.0125 * (1 - (i / 16) ** 1.7) + 0.0016)
            p.ink(tone * (0.45 + 0.75 * i / 16), 0, own)
            p.c.move_to(*pts[i])
            p.c.line_to(*pts[i + 1])
            p.c.stroke()
    for k in range(heads):
        d = r.gauss(0, 0.26)
        pts = bend(0.5 + r.gauss(0, 0.04), 0, math.pi / 2 - d * 0.4, math.pi / 2 - d * 1.5, r.uniform(0.74, 0.97), 30)
        p.line(pts, 0.005, 0.0022, 0.6, 0.35)
        for i in range(20, 31):
            x, y = pts[i]
            for side in (-1, 1):
                a = math.pi / 2 - d - side * r.uniform(0.25, 0.6)
                p.leaf(x, y, a, r.uniform(0.022, 0.04), 0.011, r.uniform(0.6, 0.95), 1.0, rib=False)


def ivy(p):
    """A mat that fills its cell, its rim ragged: laid on walls and trunks."""
    r = p.r
    for layer in range(3):
        for _ in range(210):
            a, d = r.uniform(0, 7), 0.42 * math.sqrt(r.random())
            ragged = 0.78 + 0.22 * math.sin(a * 3 + 1) * math.sin(a * 5)
            x, y = 0.5 + math.cos(a) * d * ragged, 0.5 + math.sin(a) * d * ragged
            s = r.uniform(0.05, 0.085)
            b = -math.pi / 2 + r.gauss(0, 0.8)
            tone = (0.22, 0.42, 0.68)[layer] + r.uniform(-0.1, 0.12)
            for q, l in ((0, 1), (0.9, 0.72), (-0.9, 0.72)):
                p.leaf(x, y, b + q, s * l, s * 0.66, tone, rib=q == 0)


def daisy(p):
    r = p.r
    for k in range(13):
        a = math.pi / 2 + r.gauss(0, 0.5)
        p.leaf(0.5 + r.gauss(0, 0.05), 0, a, r.uniform(0.2, 0.42), 0.045, r.uniform(0.34, 0.64))
    for k in range(9):
        d = (k - 4) * 0.13 + r.gauss(0, 0.05)
        pts = bend(0.5 + d * 0.15, 0, math.pi / 2 - d * 0.9, math.pi / 2 - d * 0.5, r.uniform(0.5, 0.9), 16)
        p.line(pts, 0.006, 0.003, 0.46)
        x, y = pts[-1]
        s = r.uniform(0.042, 0.06)
        for q in range(8):
            a = q * math.tau / 8 + d
            p.leaf(x, y, a, s, s * 0.62, 0.72 + 0.2 * math.sin(a) + r.uniform(-0.05, 0.05), 1.0, rib=False)
        p.ink(0.5, 0.5)
        p.c.arc(x, y, s * 0.26, 0, 7)
        p.c.fill()


DRAW = {
    "fern": lambda p: fern(p), "fir": lambda p: fir(p), "twig": lambda p: twig(p), "maple": lambda p: twig(p, 44, 0.12, 0.1, maple=True), "plume": lambda p: plume(p), "lupin": lupin,
    "vine": vine, "seed": seed, "ivy": ivy, "daisy": daisy, "plume2": lambda p: plume(p, 5, 0.72), "fir2": lambda p: fir(p, 8, 1.1), "frond": lambda p: fern(p, False, 26),
    "sedge": lambda p: seed(p, 44, 0), "twig2": lambda p: twig(p, 80, 0.1, 0.055), "sprig": lambda p: twig(p, 26, 0.2, 0.085),
}


def bleed(im):
    """Leaf colours run out under the clear part, so no mip level darkens a rim."""
    a = np.asarray(im).astype(np.float32)
    acc, w = np.zeros_like(a[:, :, :3]), np.zeros(a.shape[:2] + (1,), np.float32)
    al = a[:, :, 3:] / 255
    for r in (0, 2, 5, 12, 30, 70):
        pre = np.concatenate([a[:, :, :3] * al, al * 255], 2)
        b = np.stack([np.asarray(Image.fromarray(np.uint8(np.clip(pre[:, :, i], 0, 255))).filter(ImageFilter.GaussianBlur(r)) if r else np.uint8(np.clip(pre[:, :, i], 0, 255)), np.float32) for i in range(4)], 2)
        k = np.clip(1 - w, 0, 1) * np.clip(b[:, :, 3:] / 255 * (1 if r == 0 else 8), 0, 1)
        acc += b[:, :, :3] / np.maximum(b[:, :, 3:] / 255, 1e-3) * k
        w += k
    return Image.fromarray(np.concatenate([np.clip(acc / np.maximum(w, 1e-3), 0, 255), a[:, :, 3:]], 2).astype(np.uint8), "RGBA")


def main():
    atlas = np.zeros((N * 4, N * 4, 4), np.uint8)
    for i, name in enumerate(CELLS):
        p = Pen(100 + i)
        DRAW[name](p)
        im = np.array(bleed(p.done()).resize((N, N), Image.LANCZOS))
        # A clear rim: no leaf of the next cell ever shows.
        im[:2, :, 3] = im[:, :2, 3] = im[:, -2:, 3] = 0
        r, c = divmod(i, 4)
        atlas[r * N:(r + 1) * N, c * N:(c + 1) * N] = im
    Image.fromarray(atlas, "RGBA").save(sys.argv[1])


if __name__ == "__main__":
    main()
