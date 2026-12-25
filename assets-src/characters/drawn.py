"""A character out of drawings (the owner's method test, 2026-12-25): python3 assets-src/characters/drawn.py <folder of drawings> <out.vrm>

  1 measure  the drawings, front, side and back, row by row (the tables below, in pixels)
  2 build    a CC0 base body is bent to those rows; coat, hair, boots and gear are rings and strips through them
  3 paint    every face takes its colour from the drawing that looks at it most directly
  4 rig      the base body's bones and face shapes, chains for hair and coat

Space: VRM 0 (it looks to -z, its left is -x, y up), metres. Everything is made
in the drawing's stance (arms down) and taken back to the T pose at the end.
"""
import glob
import hashlib
import io
import json
import math
import os
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DIR, OUT = sys.argv[1], sys.argv[2]
BASE = ".cache/assets-src/vrm/x/base_female/Base_Female.vrm"
P = lambda *a: np.array(a, float)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def smooth(x, a, b):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- 1 the drawings

SOLE, TOP, TALL = 2554.0, 68.0, 1.72
S = TALL / (SOLE - TOP)  # metres a pixel of the front view
CX = 488.0  # its middle
CZ = 325.0  # the side view's middle
VIEWS = {n: np.asarray(Image.open(f"{DIR}/{f}").convert("RGB")).astype(np.float32) for n, f in dict(front="04-body-front.jpg", side="08-body-side.jpg", back="02-body-back.jpg", bust="10-bust-four-views.jpg").items()}
# Heights: every table counts in rows of the front view.
Y = lambda py: (SOLE - np.asarray(py, float)) * S
X = lambda px: -(np.asarray(px, float) - CX) * S
Z = lambda pz: (np.asarray(pz, float) - CZ) * S
row = lambda y: SOLE - np.asarray(y, float) / S


def look(view, v):
    """Where a point lies in a drawing, px."""
    r = row(v[..., 1])
    if view == "front":
        return np.stack([CX - v[..., 0] / S, r], -1)
    if view == "bust":
        return np.stack([367 + (-v[..., 0] / S) * 1.087, 333 + (r - TOP) * 1.087], -1)
    if view == "side":
        return np.stack([CZ + v[..., 2] / S, 59 + (r - TOP) * 0.994], -1)
    if view == "bustside":
        return np.stack([968 + (v[..., 2] / S + CZ - 332) * 1.087, 335 + (r - TOP) * 1.087], -1)
    return np.stack([485 + v[..., 0] / S, 55 + (r - TOP) * 1.006], -1)


def at(table, y):
    t = np.array(table, float)
    return np.stack([np.interp(y, t[:, 0], t[:, i]) for i in range(1, t.shape[1])], -1)


#        row   half width, front and back in the side view: the trunk
TRUNK = [[455, 55, 286, 394], [478, 57, 283, 399], [492, 66, 278, 404], [505, 92, 273, 409], [520, 122, 264, 414], [538, 143, 252, 420], [560, 150, 240, 425], [600, 160, 205, 432], [650, 172, 152, 432], [700, 178, 128, 425], [750, 171, 143, 415], [790, 152, 164, 405], [820, 147, 165, 398], [850, 135, 166, 392], [900, 128, 169, 386], [950, 141, 167, 388], [1000, 160, 162, 396], [1050, 181, 160, 408], [1100, 194, 162, 420], [1150, 205, 164, 428], [1200, 214, 168, 432], [1250, 222, 173, 430], [1300, 226, 177, 422]]
#        row   middle from the body's middle, half width, front, back: a leg
LEG = [[1200, 118, 100, 168, 432], [1300, 126, 101, 177, 422], [1400, 128, 103, 189, 408], [1500, 123, 95, 202, 404], [1600, 110, 77, 217, 398], [1700, 101, 68, 238, 389], [1780, 102, 57, 250, 390], [1850, 107, 62, 264, 408], [1900, 112, 70, 275, 424], [1980, 111, 72, 285, 432], [2100, 107, 60, 296, 425], [2300, 92, 42, 304, 402], [2450, 92, 40, 300, 400]]
#        row   middle, half width, front, back: a boot, from its top to the sole
BOOT = [[1998, 111, 76, 288, 438], [2012, 111, 78, 286, 438], [2030, 111, 76, 289, 436], [2100, 107, 66, 292, 428], [2200, 98, 50, 298, 414], [2265, 93, 51, 300, 411], [2290, 92, 52, 298, 414], [2312, 95, 43, 296, 412], [2345, 95, 47, 290, 416], [2380, 93, 53, 262, 424], [2410, 92, 56, 228, 428], [2436, 92, 62, 178, 431], [2452, 93, 65, 148, 432], [2470, 94, 68, 130, 433], [2486, 94, 70, 124, 433], [2496, 94, 71, 121, 434], [2540, 94, 71, 121, 434], [2552, 94, 66, 126, 430]]
#        row   middle, half width, front, back: a sleeve (the arm in it leans out)
SLEEVE = [[640, 243, 48, 380, 480], [700, 246, 52, 355, 500], [760, 258, 58, 345, 512], [830, 268, 62, 336, 514], [900, 272, 56, 346, 508], [940, 290, 58, 347, 503], [1000, 295, 57, 352, 501], [1060, 309, 65, 346, 500], [1120, 320, 68, 332, 496], [1152, 326, 69, 326, 492]]
CUFF = [[1149, 327, 62, 334, 484], [1152, 328, 76, 320, 497], [1160, 330, 79, 316, 499], [1200, 334, 80, 314, 498], [1245, 342, 78, 312, 494], [1258, 343, 74, 316, 488]]
#        row   front edge (from the middle, side view), widest (from the middle, side view), back
COAT = [[640, 215, 400, 232, 440, 468], [700, 205, 340, 228, 430, 468], [780, 190, 300, 222, 400, 462], [850, 170, 274, 220, 385, 458], [900, 166, 268, 217, 380, 458], [1000, 177, 274, 222, 385, 470], [1060, 184, 288, 232, 395, 490], [1120, 192, 306, 246, 405, 506], [1200, 204, 328, 268, 420, 522], [1300, 226, 352, 292, 440, 543], [1400, 241, 378, 314, 455, 560], [1600, 263, 406, 348, 490, 601], [1800, 277, 435, 376, 525, 643], [2000, 287, 460, 404, 560, 692], [2100, 289, 468, 420, 575, 702], [2250, 289, 476, 424, 585, 702]]
#        row   half width, front, back: the hair as one shell
SHELL = [[68, 12, 318, 372], [74, 48, 282, 402], [86, 78, 250, 428], [100, 100, 220, 443], [125, 121, 188, 461], [150, 134, 170, 474], [200, 147, 157, 490], [250, 151, 153, 496], [300, 152, 156, 498], [350, 153, 290, 499], [400, 155, 320, 502], [440, 158, 352, 508], [500, 166, 408, 524], [560, 178, 448, 541], [600, 187, 476, 554], [650, 197, 505, 572], [700, 206, 528, 591], [750, 214, 546, 607], [800, 221, 560, 622], [850, 226, 572, 634], [900, 229, 582, 640], [950, 226, 578, 638], [1025, 215, 560, 610]]
#        row   middle of a front lock (from the middle, side view), half width, half depth
LOCK = [[105, 62, 262, 16, 10], [150, 92, 276, 16, 18], [200, 113, 290, 22, 24], [260, 118, 312, 22, 26], [330, 117, 318, 20, 25], [400, 112, 318, 17, 23], [450, 109, 312, 18, 20], [500, 107, 296, 18, 18], [550, 111, 272, 22, 18], [600, 118, 246, 24, 17], [650, 126, 224, 22, 14], [700, 132, 212, 15, 10], [740, 131, 216, 8, 6], [764, 128, 226, 2, 2]]
#        the strand at the temple: it rounds the head off beside the eye
TEMPLE = [[180, 116, 262, 6, 14], [215, 118, 256, 10, 26], [250, 120, 254, 11, 30], [275, 124, 254, 12, 30], [300, 128, 255, 12, 28], [325, 130, 257, 10, 23], [350, 129, 260, 8, 16], [380, 126, 264, 4, 8], [398, 124, 267, 1, 2]]
#        the same for the strand behind it, before the shoulder
LOCK2 = [[288, 144, 352, 6, 10], [320, 146, 362, 12, 18], [360, 149, 376, 14, 22], [420, 154, 392, 15, 24], [480, 163, 410, 15, 22], [530, 172, 428, 12, 16], [570, 178, 446, 5, 8], [585, 180, 452, 1, 2]]

# ---------------------------------------------------------------- the base body


def load(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20 : 20 + n]), b[28 + n :]


J, BIN = load(BASE)
assert J["extensions"]["VRM"]["meta"]["licenseName"] == "CC0"
TYPES = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDE = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)


def acc(i):
    a = J["accessors"][i]
    v = J["bufferViews"][a["bufferView"]]
    return np.frombuffer(BIN, TYPES[a["componentType"]], a["count"] * WIDE[a["type"]], v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, WIDE[a["type"]]).copy()


NODE = {n["name"]: i for i, n in enumerate(J["nodes"])}
WORLD = {}


def walk(i, p):
    WORLD[i] = p + np.array(J["nodes"][i].get("translation", [0, 0, 0]), float)
    for c in J["nodes"][i].get("children", []):
        walk(c, WORLD[i])


for r in J["scenes"][0]["nodes"]:
    walk(r, np.zeros(3))
was = lambda name: WORLD[NODE["J_" + name]]

# Where the drawing has the joints, in its own stance.
POSED = {
    "Bip_C_Hips": P(0, Y(1150), Z(305)), "Bip_C_Spine": P(0, Y(1060), Z(300)), "Bip_C_Chest": P(0, Y(920), Z(300)), "Bip_C_UpperChest": P(0, Y(740), Z(325)),
    "Bip_C_Neck": P(0, Y(505), Z(352)), "Bip_C_Head": P(0, 1.491, 0.008),
}
for s, x in (("L", -1), ("R", 1)):
    m = lambda px, py, pz: P(x * px * S, Y(py), Z(pz))
    POSED |= {
        f"Bip_{s}_Shoulder": m(35, 548, 352), f"Bip_{s}_UpperArm": m(182, 566, 392), f"Bip_{s}_LowerArm": m(277, 912, 424), f"Bip_{s}_Hand": m(346, 1240, 392),
        f"Bip_{s}_UpperLeg": m(108, 1215, 305), f"Bip_{s}_LowerLeg": m(102, 1770, 322), f"Bip_{s}_Foot": m(94, 2370, 372), f"Bip_{s}_ToeBase": m(94, 2510, 215),
    }
    POSED[f"Bip_{s}_ToeBase"][1] = 0.04
FINGERS = ("Index", "Middle", "Ring", "Little", "Thumb")


def turn(a, b):
    """The least turn that takes direction a to b."""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def about(axis, a):
    x, y, z = unit(np.asarray(axis, float))
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K


HAND = 1.04
# TPOSE: the new body's joints at rest; BEND: the turn each bone has in the drawing.
TPOSE, BEND = {}, {}
for n in ("Hips", "Spine", "Chest", "UpperChest", "Neck", "Head"):
    TPOSE[f"Bip_C_{n}"], BEND[f"Bip_C_{n}"] = POSED[f"Bip_C_{n}"], np.eye(3)
for s, x in (("L", -1), ("R", 1)):
    for n in ("Shoulder", "UpperLeg", "LowerLeg", "Foot", "ToeBase"):
        TPOSE[f"Bip_{s}_{n}"], BEND[f"Bip_{s}_{n}"] = POSED[f"Bip_{s}_{n}"], np.eye(3)
    a, e, h = (POSED[f"Bip_{s}_{n}"] for n in ("UpperArm", "LowerArm", "Hand"))
    out = P(x, 0, 0)
    TPOSE[f"Bip_{s}_UpperArm"] = a
    TPOSE[f"Bip_{s}_LowerArm"] = a + out * np.linalg.norm(e - a)
    TPOSE[f"Bip_{s}_Hand"] = TPOSE[f"Bip_{s}_LowerArm"] + out * np.linalg.norm(h - e)
    # Hanging, the palm looks to the thigh: the arm turns a quarter about itself on the way down.
    BEND[f"Bip_{s}_UpperArm"] = turn(out, e - a)
    BEND[f"Bip_{s}_LowerArm"] = turn(out, h - e) 
    BEND[f"Bip_{s}_Hand"] = turn(out, P(x * 0.1, -1, 0.02)) 
    base = was(f"Bip_{s}_Hand")
    for f in FINGERS:
        for k in (1, 2, 3):
            n = f"Bip_{s}_{f}{k}"
            TPOSE[n] = TPOSE[f"Bip_{s}_Hand"] + (was(n) - base) * HAND
    # The fingers hang a little curled.
    for f in FINGERS:
        for k in (1, 2, 3):
            n = f"Bip_{s}_{f}{k}"
            curl = 0.1 if f == "Thumb" else 0.2
            BEND[n] = (BEND[f"Bip_{s}_Hand"] if k == 1 else BEND[f"Bip_{s}_{f}{k-1}"]) @ about(P(0, 0, x), -curl)
            up = f"Bip_{s}_Hand" if k == 1 else f"Bip_{s}_{f}{k-1}"
            POSED[n] = POSED[up] + BEND[up] @ (TPOSE[n] - TPOSE[up])

BONES = list(TPOSE)
PARENT = {n: None for n in BONES}
_up = {c: i for i, d in enumerate(J["nodes"]) for c in d.get("children", [])}
for n in BONES:
    if n != "Bip_C_Hips":
        PARENT[n] = J["nodes"][_up[NODE["J_" + n]]]["name"][2:]
# Eyes go with the head.
HEADUP = TPOSE["Bip_C_Head"] - was("Bip_C_Head")
for s in "LR":
    TPOSE[f"Adj_{s}_FaceEye"], PARENT[f"Adj_{s}_FaceEye"], BEND[f"Adj_{s}_FaceEye"] = was(f"Adj_{s}_FaceEye") + HEADUP, "Bip_C_Head", np.eye(3)
    POSED[f"Adj_{s}_FaceEye"] = TPOSE[f"Adj_{s}_FaceEye"]
    BONES.append(f"Adj_{s}_FaceEye")


# ---------------------------------------------------------------- 3 the sheet: the drawings, cleaned part by part


def grow(m, r):
    if r < 1:
        return m
    # A square of 2r + 1: how many are set along each axis, from running sums.
    for ax in (0, 1):
        n = m.shape[ax]
        c = np.concatenate([np.zeros_like(np.take(m, [0], ax), np.int32), np.cumsum(m, ax, dtype=np.int32)], ax)
        i = np.arange(n)
        m = np.take(c, np.minimum(i + r + 1, n), ax) > np.take(c, np.maximum(i - r, 0), ax)
    return m


def shrink(m, r):
    return ~grow(~m, r)


def spread(rgb, m):
    """Colour where the mask is false, from the nearest colours there are (a pyramid)."""
    c, w = rgb * m[..., None], m.astype(np.float32)
    levels = [(c, w)]
    while min(levels[-1][1].shape) > 2:
        c, w = levels[-1]
        h, k = (w.shape[0] + 1) // 2, (w.shape[1] + 1) // 2
        cc, ww = np.zeros((h, k, 3), np.float32), np.zeros((h, k), np.float32)
        for i in (0, 1):
            for j in (0, 1):
                a = w[i::2, j::2]
                ww[: a.shape[0], : a.shape[1]] += a
                cc[: a.shape[0], : a.shape[1]] += c[i::2, j::2]
        k_ = np.maximum(ww, 1e-6)
        levels.append((cc / k_[..., None] * np.minimum(ww, 1)[..., None], np.minimum(ww, 1)))
    c, w = levels[-1]
    c = c / np.maximum(w, 1e-6)[..., None]
    for cc, ww in levels[-2::-1]:
        up = np.asarray([np.asarray(Image.fromarray(c[..., i]).resize((ww.shape[1], ww.shape[0]), Image.BILINEAR)) for i in range(3)]).transpose(1, 2, 0)
        c = cc + up * (1 - ww)[..., None]
    return c


def stretch(rgb, m):
    """Holes from what is round them; beyond the part's own edge each row goes on as it ends."""
    out = spread(rgb, m)
    good = np.nonzero(m.sum(1) > 3)[0]
    if not len(good):
        return out
    ends = np.array([(np.nonzero(m[g])[0][0], np.nonzero(m[g])[0][-1]) for g in good])
    H = np.arange(m.shape[0])
    first, last = (np.interp(H, good, ends[:, i]).astype(int) for i in (0, 1))
    k = np.ones(25) / 25
    for i, e in enumerate((first, last)):
        c = np.array([rgb[g, max(q - 4, 0) : q + 5][m[g, max(q - 4, 0) : q + 5]].mean(0) for g, q in zip(good, ends[:, i])])
        c = np.stack([np.interp(H, good, c[:, j]) for j in range(3)], 1)
        # The colour of the edge, without its streaks.
        c = np.stack([np.convolve(np.pad(c[:, j], 12, "edge"), k, "valid") for j in range(3)], 1)
        for y in H:
            if i == 0:
                out[y, : e[y]] = c[y]
            else:
                out[y, e[y] + 1 :] = c[y]
    return out


def joined(m, seed, steps=260):
    """What of a mask hangs together with the seed."""
    ys, xs = np.nonzero(m)
    box = np.s_[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    part, on = m[box], (m & seed)[box]
    for _ in range(steps):
        more = grow(on, 2) & part
        if (more == on).all():
            break
        on = more
    out = np.zeros_like(m)
    out[box] = on
    return out


def outside(im, loose=24):
    """The ground round a figure: what is of its colour and hangs together with the picture's edge. Ink stops it."""
    near_ = np.abs(im - im[4, 4]).max(-1) < loose
    h, w = (near_.shape[0] // 2) * 2, (near_.shape[1] // 2) * 2
    n = near_[:h, :w].reshape(h // 2, 2, w // 2, 2).all((1, 3))
    q = Image.fromarray(np.pad(n, 1, constant_values=True).astype(np.uint8) * 255)
    ImageDraw.floodfill(q, (0, 0), 128)
    m = (np.asarray(q)[1:-1, 1:-1] == 128).repeat(2, 0).repeat(2, 1)
    out = np.zeros(near_.shape, bool)
    out[:h, :w] = m
    return grow(out, 1)


def paint(img):
    lum = img @ P(0.3, 0.59, 0.11).astype(np.float32)
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    sat = img.max(-1) - img.min(-1)
    return dict(img_b=b - r, lum=lum, white=(lum > 128) & (b >= r - 6), skin=(r > b + 14) & (lum > 120), dark=lum < 62, navy=(b > r + 9) & (lum > 30) & (lum < 125) & (sat < 75), blue=(b > r + 60) & (lum < 170))


def region(shape, *polys):
    im = Image.new("L", (shape[1], shape[0]))
    for q in polys:
        ImageDraw.Draw(im).polygon([tuple(map(float, a)) for a in q], fill=255)
    return np.asarray(im) > 127


LAYERS = {}


def layer(name, view, rgb, alpha=None, box=None, zoom=1):
    """A cleaned drawing on the sheet: `box` x0, y0, x1, y1 of it."""
    h, w = rgb.shape[:2]
    x0, y0, x1, y1 = box or (0, 0, w, h)
    a = np.ones((h, w), np.float32) if alpha is None else alpha.astype(np.float32)
    img = np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255])[y0:y1, x0:x1]
    if alpha is not None or zoom > 1:
        im = Image.fromarray(img.astype(np.uint8), "RGBA")
        cut_ = im.getchannel("A").filter(ImageFilter.GaussianBlur(1.7 if zoom > 1 else 1.0)) if alpha is not None and alpha.dtype == bool else im.getchannel("A")
        size = (im.width * zoom, im.height * zoom)
        rgb_ = im.convert("RGB").resize(size, Image.LANCZOS)
        img = np.dstack([np.asarray(rgb_), np.asarray(cut_.resize(size, Image.BICUBIC))]).astype(float)
    LAYERS[name] = dict(view=view, box=(x0, y0, x1, y1), img=img, zoom=zoom)


def tile(name, colors, size=(48, 256)):
    """A plain run of colour, top to bottom."""
    t = np.linspace(0, 1, size[1])
    c = np.array([[c >> 16 & 255, c >> 8 & 255, c & 255] for c in colors], float)
    v = np.stack([np.interp(t, np.linspace(0, 1, len(c)), c[:, i]) for i in range(3)], 1)
    LAYERS[name] = dict(view=None, box=(0, 0, *size), img=np.dstack([np.repeat(v[:, None], size[0], 1), np.full(size[::-1], 255.0)]))


def make_layers():
    F, SD, B, U = (VIEWS[k] for k in ("front", "side", "back", "bust"))
    f, s, b, u = (paint(i) for i in (F, SD, B, U))
    H, W = F.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    # Body, front: no coat, no hair, no ground, no ink of its outline.
    locks = region((H, W), [(355, 440), (400, 440), (398, 560), (384, 620), (376, 700), (372, 770), (352, 765), (325, 690), (330, 620), (345, 560)], [(576, 440), (622, 440), (632, 560), (650, 620), (655, 690), (628, 765), (606, 770), (600, 700), (590, 620), (578, 560)])
    locks = grow(locks & grow(f["navy"], 2), 5)
    keep = shrink(~(f["white"] | locks | f["skin"] & (yy < 455)), 4) & (yy > 448)
    upper = shrink(f["skin"], 3) & (yy > 500) & (yy < 700) & (np.abs(xx - CX) > 150) & (np.abs(xx - CX) < 232)
    outer = np.interp(yy[:, 0], *np.array([[448, 60], [500, 90], [520, 176], [600, 176], [700, 180], [790, 153], [850, 136], [900, 129], [1000, 160], [1050, 181], [1150, 203], [1300, 227], [1400, 232], [1600, 189], [1700, 171], [1780, 160], [1900, 182], [1980, 185], [2576, 185]], float).T)
    keep &= np.abs(xx - CX) < (outer - 7)[:, None]
    inner = np.interp(yy[:, 0], [1270, 1290, 1400, 1600, 1780, 1900, 2000], [0, 28, 26, 34, 46, 44, 42])
    keep &= (yy < 1280) | (np.abs(xx - CX) > (inner + 7)[:, None])
    legs = (yy > 1172)
    # The left leg is the right one's mirror: strap and holster are things of their own.
    Fm, km = F[:, np.clip(2 * int(CX) - np.arange(W), 0, W - 1)], keep[:, np.clip(2 * int(CX) - np.arange(W), 0, W - 1)]
    left = legs & (xx > CX)
    body = np.where(left[..., None], Fm, F)
    keep |= upper
    # Cloth is filled from cloth and skin from skin, on their own sides of the armhole.
    hole = np.interp(yy, [440, 500, 560, 600, 650, 700], [150, 141, 158, 167, 172, 185])
    on = np.where(left, km, keep)
    cloth_ = stretch(body, on & ~((yy < 800) & grow(f["skin"], 1)) & ~((np.abs(xx - CX) > hole) & (yy < 700)))
    bare = spread(F, shrink(f["skin"] & (yy > 505) & (yy < 780) & (np.abs(xx - CX) > 145), 3))
    ink = np.abs(np.abs(xx - CX) - hole) < 1.6
    body = np.where(((np.abs(xx - CX) > hole) & (yy < 700) & (yy > 495))[..., None], bare, cloth_)
    body = np.where((ink & (yy > 505) & (yy < 690))[..., None], 28.0, body)
    # Beside the locks the top is plain cloth: its own colour of that row, no trace of strap, hair or skin.
    mid_ = (np.abs(xx - CX) < 84) & on
    tone = np.array([np.median(body[y][mid_[y]], 0) if mid_[y].sum() > 20 else (40, 42, 50) for y in range(H)])
    tone = np.stack([np.convolve(np.pad(tone[:, i], 6, "edge"), np.ones(13) / 13, "valid") for i in range(3)], 1)
    w_ = smooth(np.abs(xx - CX), 78, 100) * smooth(yy, 496, 520) * (1 - smooth(yy, 772, 792))
    body = body + (tone[:, None] - body) * w_[..., None]
    layer("body", "front", body.astype(np.float32), box=(230, 440, 746, 2060))
    skin = shrink(f["skin"] & (yy > 490) & (yy < 800) & (np.abs(xx - CX) > 150), 4)
    layer("arms", "front", spread(F, skin), box=(230, 500, 746, 820))
    rows = body[1185:2060, 280:440]
    ok = keep[1185:2060, 280:440, None]
    med = (rows * ok).sum(1) / np.maximum(ok.sum(1), 1)
    LAYERS["legback"] = dict(view="rows", box=(0, 1185, 48, 2060), img=np.dstack([np.repeat(np.minimum(med, 70)[:, None] * 0.9, 48, 1), np.full((875, 48), 255.0)]))
    # Legs from the side: the holster, the straps and the glove are left out.
    H2, W2 = SD.shape[:2]
    y2, x2 = np.mgrid[0:H2, 0:W2]
    gear = region((H2, W2), [(196, 1130), (330, 1130), (420, 1240), (430, 1420), (398, 1580), (300, 1600), (240, 1560), (180, 1490), (170, 1410), (240, 1330)])
    leg = shrink(~(s["white"] | s["skin"] | gear), 4) & (y2 > 1160) & (y2 < 2060) & (x2 > 180) & (x2 < 432)
    layer("legside", "side", stretch(SD, leg), box=(150, 1150, 450, 2060))
    # Boots.
    bt = region((H, W), [(290, 1970), (690, 1970), (690, 2560), (290, 2560)])
    m = shrink(bt & ~f["white"] & (f["lum"] < 125), 3)
    m &= (np.abs(np.abs(xx - CX) - 98) < 90)
    layer("bootfront", "front", spread(F, m), box=(300, 1975, 676, 2565))
    m = shrink((y2 > 1965) & (x2 < 445) & (s["lum"] < 125) & ~s["white"] & ~grow((s["img_b"] > 45) & (x2 < 190), 3), 3)
    layer("bootside", "side", spread(SD, m), box=(105, 1970, 450, 2540))
    H3, W3 = B.shape[:2]
    y3, x3 = np.mgrid[0:H3, 0:W3]
    m = shrink((y3 > 2175) & (b["lum"] < 125) & ~b["white"], 3)
    layer("bootback", "back", spread(B, m), box=(290, 1970, 690, 2570))
    # The coat: whatever is white on it, and what lies on it.
    def coat(im, k, yy, xx, on, ban=None):
        ban = np.zeros(yy.shape, bool) if ban is None else ban
        solid = k["white"] & ~k["skin"] & ~outside(im) & ~ban
        solid = shrink(grow(solid, 1), 1)
        # Folds, seams and stitches belong to it; the ink round it does not.
        inner = shrink(shrink(grow(solid, 4), 4) & ~grow(ban, 2), 6) | shrink(on, 5)
        base = stretch(im, shrink(solid, 5) & ~grow(on, 3))
        return np.where(inner[..., None], im, base)
    band = region((H, W), [(700, 770), (822, 745), (852, 870), (704, 925)])
    lace = region((H, W), [(772, 900), (846, 896), (862, 1052), (806, 1058)])
    pocket = region((H, W), [(166, 838), (220, 806), (228, 830), (172, 858)])
    tab = region((H, W), [(832, 1168), (912, 1168), (912, 1262), (832, 1262)])
    layer("coatfront", "front", coat(F, f, yy, xx, pocket, grow(band | lace | tab, 3)), box=(60, 590, 920, 1290))
    # The coat's own body: what the sleeves hide is filled from what is beside it.
    arm_ = (yy > 700) & (yy < 1440) & (np.abs(xx - CX) > np.interp(yy, [700, 760, 1000, 1240, 1300, 1440], [212, 208, 212, 222, 236, 250]))
    # Its left front edge is spoilt in the drawing: the right one, mirrored.
    panel = coat(F, f, yy, xx, pocket & False, arm_)
    panel = np.where((xx > CX)[..., None], panel[:, np.clip(2 * int(CX) - np.arange(W), 0, W - 1)], panel)
    layer("panelfront", "front", panel, box=(180, 590, 800, 2250))
    im_ = Image.fromarray(np.where((region((H2, W2), [(300, 740), (406, 740), (406, 910), (300, 910)]))[..., None], P(38, 39, 46), SD).astype(np.uint8))
    d = ImageDraw.Draw(im_)
    for a, b_ in (((341, 776), (397, 886)), ((397, 776), (341, 886))):
        d.line((*a, *b_), fill=(16, 16, 22), width=11)
        d.line((*a, *b_), fill=(186, 192, 212), width=6)
    crossed = np.asarray(im_).astype(np.float32)
    # The armband by itself: the collar lies over it in every drawing.
    for n, view, im, poly, box in (("bandfront", "front", F, [(718, 838), (765, 792), (796, 768), (816, 764), (843, 864), (714, 914)], (690, 730, 870, 940)), ("bandside", "side", crossed, [(330, 770), (404, 770), (475, 766), (508, 772), (517, 868), (404, 884), (330, 892)], (320, 720, 540, 920)), ("bandback", "back", B, [(176, 768), (284, 800), (284, 898), (146, 864)], (110, 720, 310, 930))):
        layer(n, view, np.where(region(im.shape[:2], poly)[..., None], im, P(38, 39, 46).astype(np.float32)), box=box)
    tile("beltplain", [0x37333A, 0x37333A], (32, 32))
    tile("bandplain", [0x26272E, 0x26272E], (32, 32))
    band = region((H2, W2), [(330, 790), (412, 738), (515, 740), (528, 880), (352, 905)])
    lace = region((H2, W2), [(398, 872), (492, 868), (492, 1045), (398, 1045)])
    glove = region((H2, W2), [(300, 1240), (430, 1240), (430, 1420), (300, 1420)])
    out = glove | region((H2, W2), [(180, 1500), (395, 1500), (470, 2110), (180, 2130)]) | region((H2, W2), [(100, 1040), (300, 1040), (300, 1240), (370, 1500), (100, 1500)])
    over = region((H2, W2), [(452, 560), (720, 560), (720, 1040), (560, 1040), (512, 760), (478, 660)])  # hair before the collar
    side = coat(SD, s, y2, x2, band | lace, out | over)
    layer("coatside", "side", side, box=(240, 590, 710, 1290))
    arm_ = region((H2, W2), [(300, 700), (560, 700), (540, 1000), (520, 1260), (440, 1440), (300, 1440)])
    layer("panelside", "side", coat(SD, s, y2, x2, band & False, out | over | arm_), box=(240, 590, 710, 2240))
    band = region((H3, W3), [(158, 746), (290, 780), (290, 918), (128, 868)])
    lace = region((H3, W3), [(120, 895), (190, 895), (180, 1050), (118, 1050)])
    pocket = region((H3, W3), [(764, 796), (816, 826), (816, 850), (764, 818)])
    hair = shrink(b["navy"] | b["dark"], 1) & (y3 < 1030) & (np.abs(x3 - 485) < 232)
    tab = region((H3, W3), [(84, 1160), (190, 1160), (190, 1262), (84, 1262)])
    layer("coatback", "back", coat(B, b, y3, x3, band & False, grow(hair | band | lace | pocket | tab, 3)), box=(40, 595, 940, 1290))
    arm_ = (y3 > 720) & (y3 < 1260) & (np.abs(x3 - 485) > np.interp(y3, [720, 900, 1060, 1260], [196, 205, 216, 236]))
    layer("panelback", "back", coat(B, b, y3, x3, band & False, grow(hair, 3) | arm_), box=(175, 595, 795, 2245))
    # Hair: cut out along its own outline.
    def cut(k, yes):
        core = grow(shrink(k["navy"] & yes, 1), 3)
        return core & (k["navy"] | k["dark"] | k["blue"] | (k["lum"] < 150) & ~k["skin"] & ~k["white"]) & yes
    H4, W4 = U.shape[:2]
    y4, x4 = np.mgrid[0:H4, 0:W4]
    m = cut(u, (y4 < 594) & (x4 < 560))
    m = joined(m | (y4 < 470) & (x4 < 560), y4 < 470)
    layer("hairfront", "bust", spread(U, shrink(m, 1) & ~((y4 < 470) & u["white"] & (u["lum"] > 175))), m, box=(180, 325, 556, 600), zoom=2)
    m = cut(u, (y4 < 800) & (x4 > 730) & (x4 < 1200))
    m |= (x4 > 1035) | (y4 < 480)
    m &= ~((y4 > 690) & (x4 > 930) & (x4 < 1035) | (y4 > 690) & (x4 < 925))
    m &= ~region((H4, W4), [(846, 548), (916, 540), (916, 626), (846, 626)])  # brow and lashes are the face's
    m &= joined(m, y4 < 470) | (x4 > 925)
    ground = np.abs(U - U[4, 4]).max(-1) < 16
    layer("hairside", "bustside", spread(U, shrink(m & ~grow(ground, 3) & ~grow(u["skin"], 1) & ~((y4 > 640) & (x4 > 930) & (x4 < 1075)) & (u["navy"] | u["dark"]) & ~grow(u["dark"] & (y4 > 640), 2), 2)), m, box=(730, 325, 1190, 800), zoom=2)
    m = b["navy"] | b["dark"]
    near_ = (np.abs(x3 - 485) < 230) & (y3 < 1030)
    m = grow(shrink(b["navy"] & near_, 1), 3) & m & near_
    m = joined(m, y3 < 600, 330)
    full = m | (y3 < 715)
    layer("hairback", "back", spread(B, shrink(m, 3) & (b["lum"] > 30)), full, box=(240, 45, 730, 1032))
    m = shrink(s["navy"] & (s["lum"] > 34) & (x2 > np.interp(y2, [380, 480, 600, 700, 900], [420, 455, 500, 545, 560])) & (y2 > 380) & (y2 < 1030), 3)
    tips = (y2 < 715) | (x2 > 545) & (s["navy"] | s["dark"] | s["blue"])
    layer("hairlow", "side", stretch(SD, m), tips, box=(340, 400, 650, 1032))
    m = shrink(region((H, W), [(355, 300), (396, 300), (398, 560), (384, 620), (376, 700), (372, 770), (352, 765), (325, 690), (330, 620), (345, 560)], [(580, 300), (622, 300), (632, 560), (650, 620), (655, 690), (628, 765), (606, 770), (600, 700), (590, 620), (578, 560)]) & f["navy"] & ~f["blue"], 2)
    layer("lockfront", "front", spread(F, m), box=(310, 200, 666, 775))
    m = shrink(region((H2, W2), [(295, 250), (345, 250), (342, 440), (325, 520), (300, 580), (280, 640), (278, 750), (232, 700), (232, 640), (262, 560), (290, 480)]) & s["navy"] & (s["lum"] > 44), 2)
    layer("lockside", "side", spread(SD, m), box=(215, 190, 360, 765))
    # The face: no hair, no eyes; what is left is skin, the nose, the mouth and the blush.
    eyes = region((H4, W4), [(250, 540), (482, 540), (482, 622), (400, 622), (335, 622), (250, 622)])
    m = u["skin"] & (y4 > 480) & (y4 < 742) & (x4 > 262) & (x4 < 472)
    m = shrink(m, 5) & ~eyes & (y4 > 600)
    m |= region((H4, W4), [(338, 630), (395, 630), (395, 704), (338, 704)])
    layer("face", "bust", spread(U, m), box=(230, 480, 505, 770), zoom=2)
    layer("ear", "bustside", spread(U, shrink(u["skin"] & (x4 > 975), 1)), box=(960, 540, 1050, 665))
    layer("raw", "front", F, box=(290, 795, 790, 1610))
    layer("rawside", "side", SD, box=(170, 1200, 410, 1600))
    ink = u["lum"] < 125
    lid = region((H4, W4), [(253, 584), (262, 571), (272, 565), (300, 567), (324, 571), (336, 588), (333, 593), (325, 588), (316, 580), (288, 579), (277, 589), (272, 603), (288, 610), (320, 611), (320, 616), (288, 619), (274, 614), (264, 602), (258, 594)])
    lash = np.clip((150 - u["lum"]) / 90, 0, 1) * lid * ~grow(u["blue"] & (y4 > 582), 1)
    layer("lash", "bust", np.full_like(U, 22.0) + (15, 8, 12), lash, box=(248, 558, 342, 624), zoom=5)
    brow = np.zeros((H4, W4), bool)
    for x in range(268, 330):
        c = 549.5 + 6 * smooth(x, 285, 330)
        t = 2.4 * smooth(x, 266, 290) * (1 - 0.6 * smooth(x, 312, 330)) + 0.4
        brow[int(round(c - t)) : int(round(c + t)) + 1, x] = True
    layer("brow", "bust", np.full_like(U, 30.0), brow, box=(260, 540, 340, 562), zoom=5)
    r = np.hypot((x4 - 303) / 19.5, (y4 - 596) / 20.5)
    layer("iris", "irisl", spread(U, r < 0.97), np.clip((1.04 - r) * 12, 0, 1), box=(280, 573, 326, 620), zoom=4)
    tile("skin", [0xFBE6DA, 0xF7DCCF], (32, 32))
    tile("white", [0xC9CCDC, 0xF4F5FA, 0xFAFAFD], (32, 64))
    tile("glove", [0x3B3B42, 0x2C2C33], (32, 64))
    tile("navy", [0x34405A, 0x2E3850], (32, 64))
    tile("inner", [0x35549E, 0x3D62BC, 0x3A5FB8, 0x2F4C99], (32, 256))
    tile("lining", [0x8F92B4, 0x9EA3C4, 0xAEB6D2], (32, 256))
    tile("black", [0x26272E, 0x23242B], (32, 64))
    tile("trunkback", [0x24262D, 0x24262D, 0x26282F], (32, 64))
    tile("steel", [0x8A8FA0, 0x5A5E70], (32, 32))
    tile("ink", [0x15151B, 0x15151B], (32, 32))
    # The harness: webbing with stitched edges, a keeper and two buckles.
    w_, h_ = 96, 768
    im = Image.new("RGB", (w_, h_), (70, 74, 86))
    d = ImageDraw.Draw(im)
    d.rectangle((16, 0, 80, h_), fill=(84, 89, 102))
    for x in (0, 1, 2, 3, 92, 93, 94, 95):
        d.line((x, 0, x, h_), fill=(20, 20, 26))
    for x in (14, 81):
        for y in range(0, h_, 12):
            d.line((x, y, x, y + 6), fill=(128, 133, 150))
    for y in (110, 380, 610):
        d.rectangle((3, y, 92, y + 26), fill=(56, 59, 69), outline=(18, 18, 24), width=3)
    for y in (210, 480):
        d.rectangle((2, y, 93, y + 58), fill=(108, 113, 128), outline=(18, 18, 24), width=4)
        d.rectangle((14, y + 12, 81, y + 44), fill=(52, 55, 64), outline=(18, 18, 24), width=3)
        d.rectangle((6, y + 60, 89, y + 70), fill=(196, 201, 216), outline=(18, 18, 24), width=2)
    LAYERS["strapweb"] = dict(view=None, box=(0, 0, w_, h_), img=np.dstack([np.asarray(im).astype(float), np.full((h_, w_), 255.0)]))


# ---------------------------------------------------------------- 2 the shapes

NAMES = list(BONES)  # chains are added below
PARTS = []  # (vertices, faces, uv layer of every face, weights, material, mirrored uv, normals, morph)


def chain(prefix, pts, parent):
    out = []
    for k, p in enumerate(pts):
        n = f"Sec_{prefix}{k}"
        NAMES.append(n)
        TPOSE[n] = POSED[n] = p
        BEND[n], PARENT[n] = np.eye(3), parent if k == 0 else out[-1]
        out.append(n)
    return out


class W:
    """Weights while a part is made: any bones, the four strongest in the end."""

    def __init__(self, n):
        self.w = np.zeros((n, 260), np.float32)

    def add(self, name, k):
        self.w[:, NAMES.index(name)] += k
        return self

    def done(self):
        w = self.w[:, : len(NAMES)]
        top = np.argsort(-w, 1)[:, :4]
        ww = np.take_along_axis(w, top, 1)
        ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9)
        return np.where(ww > 0, top, 0), ww


def normals(v, f):
    n = np.zeros_like(v)
    q = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], q)
    # Points in one place share their normal.
    _k, inv = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.ravel()
    m = np.zeros((inv.max() + 1, 3))
    np.add.at(m, inv, n)
    return unit(m[inv])


def quads(nu, nv, closed):
    i, j = np.meshgrid(np.arange(nu if closed else nu - 1), np.arange(nv - 1))
    a, b = j * nu + i, j * nu + (i + 1) % nu
    c, d = a + nu, b + nu
    q = np.stack([a, b, d, c], -1).reshape(-1, 4)
    return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def outward(v, f, centre):
    """Faces turned to look away from `centre` (a point, or one for every face)."""
    q = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    away = v[f].mean(1) - centre
    return f[:, ::-1] if (q * away).sum() < 0 else f


def put(name, v, f, layers, w, material="cloth", n=None, morph=None, outline=True):
    """`layers`: the layer of every face, or one for all."""
    if not outline and material == "cloth":
        material = "plain"  # linings: ink round them would show through the gaps in what lies over them
    if isinstance(layers, str):
        layers = np.full(len(f), layers, object)
    PARTS.append(dict(name=name, v=v, f=f, layers=np.asarray(layers, object), w=w, material=material, n=normals(v, f) if n is None else n, morph=morph, outline=outline))


def facing(v, f, front, side, back, bias=(1.0, 1.0, 1.0), pair=True):
    """The drawing that looks at each face most directly."""
    n = normals(v, f)[f].mean(1)
    if pair:  # both halves of a square go by the same drawing
        n = np.tile((n[: len(n) // 2] + n[len(n) // 2 :]) / 2, (2, 1))
    k = np.stack([-n[:, 2] * bias[0], np.abs(n[:, 0]) * bias[1], n[:, 2] * bias[2]], 1)
    return np.array([front, side, back], object)[np.argmax(k, 1)]


def by_column(lay, n):
    """Every column of a sheet keeps to one drawing, so a seam runs once, down its length."""
    col = np.arange(len(lay)) % n
    out = lay.copy()
    for c in range(n):
        names, k = np.unique(lay[col == c].astype(str), return_counts=True)
        out[col == c] = names[np.argmax(k)]
    return out


def rings(table, rows, nu, x0=0.0, sign=1, square=1.0):
    """Closed rings: table of row, middle, half width, front, back (or row, half width, front, back)."""
    t = at(table, rows)
    if t.shape[1] == 3:
        t = np.concatenate([np.zeros((len(t), 1)), t], 1)
    a = np.linspace(0, math.tau, nu, endpoint=False)
    s_, c_ = np.sin(a), np.cos(a)
    e = 1 / square
    sx, cz = np.sign(s_) * np.abs(s_) ** e, np.sign(c_) * np.abs(c_) ** e
    mid, half = (t[:, 2] + t[:, 3]) / 2, (t[:, 3] - t[:, 2]) / 2
    x = sign * (t[:, 0, None] + t[:, 1, None] * sx) * S
    z = Z(mid[:, None] - half[:, None] * cz)
    y = np.broadcast_to(Y(rows)[:, None], x.shape)
    return np.stack([x, y, z], -1)


def cut_along(v, w, f, tags, g):
    """The mesh with its triangles cut where `g` (a value for every point) passes zero. `tags` go with the faces."""
    g = np.where(np.abs(g) < 1e-4, 1e-4, g)
    on = g > 0
    n = on[f].sum(1)
    keep, mixed = f[(n == 0) | (n == 3)], (n == 1) | (n == 2)
    m, lone = f[mixed], n[mixed] == 1
    # First the corner that is alone on its side.
    k = np.argmax(on[m] == lone[:, None], 1)
    a, b, c = (np.take_along_axis(m, ((k + i) % 3)[:, None], 1)[:, 0] for i in range(3))
    e = np.sort(np.concatenate([np.stack([a, b], 1), np.stack([a, c], 1)]), 1)
    u, ix = np.unique(e, axis=0, return_inverse=True)
    ix = ix.ravel() + len(v)
    t = (g[u[:, 0]] / (g[u[:, 0]] - g[u[:, 1]]))[:, None]
    p, q = ix[: len(m)], ix[len(m) :]
    old = np.concatenate([np.nonzero(~mixed)[0], np.tile(np.nonzero(mixed)[0], 3)])
    f2 = np.concatenate([keep, np.stack([a, p, q], 1), np.stack([p, b, c], 1), np.stack([p, c, q], 1)])
    mix = lambda x: np.concatenate([x, x[u[:, 0]] * (1 - t) + x[u[:, 1]] * t])
    return mix(v), mix(w), f2, [x[old] for x in tags]


# ------------------------------------------------ the body

HOLE = lambda r: np.interp(r, [440, 500, 530, 560, 600, 650, 700, 720, 760, 1000], [150, 147, 153, 159, 166, 173, 184, 188, 187, 187])
THROAT = lambda z: np.interp(z, [290, 384], [458, 437])


def body():
    mesh = next(m for m in J["meshes"] if m["name"].startswith("Body"))
    prims = [p for p in mesh["primitives"] if "Body_00_SKIN" in J["materials"][p["material"]]["name"]]
    at_ = prims[0]["attributes"]
    v, jn, w = acc(at_["POSITION"]).astype(float), acc(at_["JOINTS_0"]).astype(int), acc(at_["WEIGHTS_0"]).astype(float)
    node = next(i for i, n in enumerate(J["nodes"]) if n.get("mesh") == J["meshes"].index(mesh))
    joints = J["skins"][J["nodes"][node]["skin"]]["joints"]
    names = []
    for j in joints:
        n = J["nodes"][j]["name"][2:]
        while n not in BONES:
            n = J["nodes"][_up[NODE["J_" + n]]]["name"][2:] if "J_" + n in NODE else "Bip_C_Hips"
            if n not in BONES and "J_" + n not in NODE:
                n = "Bip_C_Hips"
        names.append(n)
    w0 = np.zeros((len(v), len(NAMES)))
    for k in range(4):
        np.add.at(w0, (np.arange(len(v)), np.array([NAMES.index(n) for n in names])[jn[:, k]]), w[:, k])
    # Two of its pieces: the body, the hands. Feet are boots here.
    faces = [acc(prims[i]["indices"]).reshape(-1, 3).astype(int) for i in (0, 2)]
    f = np.concatenate(faces)
    hand = np.concatenate([np.zeros(len(faces[0]), bool), np.ones(len(faces[1]), bool)])
    used, inv = np.unique(f, return_inverse=True)
    v, w0, f = v[used], w0[used], inv.reshape(-1, 3)
    # Once finer: the measured rows need points to hold on to.
    for _ in range(1):
        e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
        u, ei = np.unique(e, axis=0, return_inverse=True)
        ei = ei.ravel().reshape(3, -1).T + len(v)
        v, w0 = np.concatenate([v, (v[u[:, 0]] + v[u[:, 1]]) / 2]), np.concatenate([w0, (w0[u[:, 0]] + w0[u[:, 1]]) / 2])
        f = np.concatenate([np.stack([f[:, 0], ei[:, 0], ei[:, 2]], 1), np.stack([f[:, 1], ei[:, 1], ei[:, 0]], 1), np.stack([f[:, 2], ei[:, 2], ei[:, 1]], 1), ei])
        hand = np.tile(hand, 4)
    # Into the drawing's stance, each bone's length as measured.
    kids = {n: [c for c in BONES if PARENT[c] == n] for n in BONES}
    out = np.zeros_like(v)
    for i, n in enumerate(BONES):
        k = w0[:, i]
        if not k.any():
            continue
        a = was(n)
        nxt = dict(Shoulder="UpperArm", UpperArm="LowerArm", LowerArm="Hand", UpperLeg="LowerLeg", LowerLeg="Foot", Hips="Spine", Spine="Chest", Chest="UpperChest", UpperChest="Neck", Neck="Head").get(n.split("_")[-1])
        m = np.eye(3)
        if nxt:
            c = n.replace(n.split("_")[-1], nxt)
            d0, d1 = was(c) - a, TPOSE[c] - TPOSE[n]
            ax = int(np.argmax(np.abs(d0)))
            m[ax, ax] = abs(d1[ax] / d0[ax])
            if "Arm" in n:
                m[1, 1] = m[2, 2] = 0.94
        elif "Hand" in n or any(q in n for q in FINGERS):
            m *= HAND
        out += k[:, None] * (POSED[n] + (v - a) @ (BEND[n] @ m).T)
    v = out
    # Row by row to the measured widths and depths.
    r = row(v[:, 1])
    arm = w0[:, [i for i, n in enumerate(BONES) if any(q in n for q in ("Arm", "Hand", *FINGERS))]].sum(1)
    trunk = arm < 0.35
    leg = smooth(r, 1255, 1300)

    def extent(mask, x, rr, lo, hi, step=14):
        rows_ = np.arange(lo, hi, step)
        out = []
        for q in rows_:
            m = mask & (np.abs(rr - q) < step * 1.1)
            out.append([q, x[m].min(), x[m].max()] if m.sum() > 6 else [q, np.nan, np.nan])
        o = np.array(out)
        for i in (1, 2):
            g = np.isfinite(o[:, i])
            o[:, i] = np.interp(o[:, 0], o[g, 0], o[g, i])
            o[:, i] = np.convolve(np.pad(o[:, i], 1, "edge"), [0.25, 0.5, 0.25], "valid")
        return o

    x, z = v[:, 0] / S, v[:, 2] / S + CZ
    # The measured rows without their corners.
    fine = np.arange(440, 1330, 4.0)
    q_ = at(TRUNK, fine)
    q_ = np.stack([np.convolve(np.pad(q_[:, i], 6, "edge"), np.hanning(15)[1:-1] / np.hanning(15).sum(), "valid") for i in range(3)], 1)
    trunk_ = np.concatenate([fine[:, None], q_], 1)
    ex, ez = extent(trunk, np.abs(x), r, 455, 1310), extent(trunk, z, r, 455, 1310)
    t = at(trunk_, r)
    e_x, e_z = at(ex, r), at(ez, r)
    tx = x * t[:, 0] / np.maximum(e_x[:, 1], 1)
    tz = t[:, 1] + (z - e_z[:, 0]) / np.maximum(e_z[:, 1] - e_z[:, 0], 1) * (t[:, 2] - t[:, 1])
    # The waist is one smooth round: nothing of the base body's ribs and folds shows at its edge.
    mid, deep = (t[:, 1] + t[:, 2]) / 2, (t[:, 2] - t[:, 1]) / 2
    a_ = np.arctan2(tx / np.maximum(t[:, 0], 1), -(tz - mid) / np.maximum(deep, 1))
    e_ = 2 / 2.35
    rx = t[:, 0] * np.sign(np.sin(a_)) * np.abs(np.sin(a_)) ** e_
    rz = mid - deep * np.sign(np.cos(a_)) * np.abs(np.cos(a_)) ** e_
    round_ = smooth(r, 800, 846) * (1 - smooth(r, 1100, 1165)) * trunk
    tx, tz = tx + (rx - tx) * round_, tz + (rz - tz) * round_
    lx, lz = tx.copy(), tz.copy()
    for s in (-1, 1):
        m = trunk & (np.sign(x) == s) & (r > 1200)
        mm = m & (r > 1230)
        a, b = extent(mm, x * s, r, 1235, 2060), extent(mm, z, r, 1235, 2060)
        l = at(LEG, r[m])
        a, b = at(a, r[m]), at(b, r[m])
        lx[m] = s * (l[:, 0] + ((x[m] * s - a[:, 0]) / (a[:, 1] - a[:, 0]) * 2 - 1) * l[:, 1])
        lz[m] = l[:, 2] + (z[m] - b[:, 0]) / (b[:, 1] - b[:, 0]) * (l[:, 3] - l[:, 2])
    k = (1 - smooth(arm, 0.02, 0.5)) * smooth(r, 432, 456)
    v[:, 0] += ((tx + (lx - tx) * leg) - x) * S * k
    v[:, 2] += ((tz + (lz - tz) * leg) - z) * S * k
    keep = (r[f].min(1) < 2050) & ~((r[f].min(1) > 2040))
    f, hand = f[keep], hand[keep]
    # Cloth ends in clean lines: the armholes, the throat.
    arm_ = [i for i, n in enumerate(BONES) if any(q in n for q in ("Arm", "Hand", *FINGERS))]
    hole = lambda v: np.where(row(v[:, 1]) < 1000, np.abs(v[:, 0]) / S - HOLE(row(v[:, 1])), 60.0)
    collar = lambda v: THROAT(v[:, 2] / S + CZ) - row(v[:, 1])
    for g in (hole, lambda v: hole(v) + 3.2, lambda v: hole(v) + 9, lambda v: hole(v) + 34, lambda v: hole(v) + 40, collar, lambda v: collar(v) + 3.0):
        v, w0, f, (hand,) = cut_along(v, w0, f, [hand], g(v))
    arm = w0[:, arm_].sum(1)
    c = v[f].mean(1)
    rc, nrm = row(c[:, 1]), normals(v, f)[f].mean(1)
    nz = nrm[:, 2]
    hf, cf = hole(v)[f].mean(1), collar(v)[f].mean(1)
    top = rc < 735
    armf = (arm[f].mean(1) > 0.3) & (rc > 700) | (hf > 0) & (rc < 1000) & (rc > 470)
    bare = armf | (cf > 0) & (rc < 470)
    lay = facing(v, f, "body", "legside", "legback", (1.0, 0.85, 1.0), False)
    lay = np.where(rc < 1240, np.where(nz < 0.35, "body", "trunkback"), lay)
    lay = np.where((rc > 838) & (rc < 1110) & (nz >= 0.35), "skin", lay)
    ink = (hf > -3.2) & (hf <= 0) & top & (rc > 470) | (cf > -3) & (cf <= 0) & (rc < 470)
    lay = np.where(ink & ~bare, "ink", lay)
    lay = np.where(bare, "skin", lay)
    lay = np.where(hand | (arm[f].mean(1) > 0.3) & (rc > 1225), "glove", lay)
    full = W(len(v))
    full.w[:, : w0.shape[1]] = w0
    ww, nn = full.done(), normals(v, f)
    flesh = (lay == "skin") | (lay == "body") & (rc > 838) & (rc < 1110)
    put("body", v, f[~flesh], lay[~flesh], ww, n=nn)
    put("flesh", v, f[flesh], lay[flesh], ww, "skin", n=nn)
    # The harness: a strap over the shoulder, down before the armhole and away under the arm.
    #       from the middle, row, side view
    PATH = [[140, 520, 442], [136, 492, 400], [136, 508, 352], [138, 560, 312], [143, 625, 296], [158, 690, 312], [170, 745, 350], [166, 792, 392]]
    wide = 19 * S
    for sg in (-1, 1):
        q = np.array(PATH, float)
        q = np.stack([-sg * -q[:, 0] * S, Y(q[:, 1]), Z(q[:, 2])], 1)
        cloth_ = np.unique(f[(lay == "body") | (lay == "trunkback") | (lay == "ink")])
        # On the cloth, then even and smooth.
        q = np.stack([v[cloth_[np.argsort(((v[cloth_] - p) ** 2).sum(1))[:6]]].mean(0) for p in q])
        t = np.linspace(0, 1, 121)
        q = np.stack([np.interp(t, np.linspace(0, 1, len(q)), q[:, i]) for i in range(3)], 1)
        q = np.stack([np.convolve(np.pad(q[:, i], 12, "reflect", reflect_type="odd"), np.ones(25) / 25, "valid") for i in range(3)], 1)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])

        def across(p):
            d = np.linalg.norm(p[:, None] - q[None], axis=-1)
            i = d.argmin(1)
            along = unit(q[np.minimum(i + 2, 120)] - q[np.maximum(i - 2, 0)])
            off = p - q[i]
            return d.min(1), run[i] + (off * along).sum(1), off, along

        near_ = (np.linalg.norm(v[f].mean(1)[:, None] - q[None, ::6], axis=-1).min(1) < 3 * wide) & ~bare & ~hand
        used, ix = np.unique(f[near_], return_inverse=True)
        sv, sw, sf = v[used], np.concatenate([w0[used], nn[used]], 1), ix.reshape(-1, 3)
        for edge in (wide, wide - 3.5 * S):
            sv, sw, sf, _t = cut_along(sv, sw, sf, [], edge - across(sv)[0])
        sf = sf[across(sv[sf].mean(1))[0] < wide]
        used, ix = np.unique(sf, return_inverse=True)
        sv, sn, sw, sf = sv[used], unit(sw[used, -3:]), sw[used, :-3], ix.reshape(-1, 3)
        d, along_, off, tan = across(sv)
        u = (np.cross(tan, sn) * off).sum(1) * sg / wide
        k = W(len(sv))
        k.w[:, : sw.shape[1]] = sw
        LAYERS["strapweb%d" % sg] = LAYERS["strapweb"]
        LAYERS_UV["strapweb%d" % sg] = ("given", np.stack([np.clip(u * 0.5 + 0.5, 0, 1), np.clip(along_ / run[-1], 0, 1)], 1))
        put("harness%d" % sg, sv + sn * (np.clip((wide - d) / (3.5 * S), 0, 1) * 7 * S)[:, None], sf, "strapweb%d" % sg, k.done())
    return v, w0


def near(v, bv, bw, k=6, only=None):
    """The body's weights at the nearest points of it."""
    pick = np.arange(len(bv)) if only is None else np.nonzero(only)[0]
    out = W(len(v))
    for i in range(0, len(v), 1500):
        d = ((v[i : i + 1500, None] - bv[pick][None]) ** 2).sum(-1)
        ix = np.argpartition(d, k, 1)[:, :k]
        w = 1 / (np.take_along_axis(d, ix, 1) + 1e-6)
        w /= w.sum(1, keepdims=True)
        out.w[i : i + 1500, : bw.shape[1]] = (bw[pick][ix] * w[..., None]).sum(1)
    return out


# ------------------------------------------------ hair


def MID(r):
    """The side view's line where the long hair's sheet ends: from the shoulders down behind collar and coat."""
    return np.interp(r, [300, 420, 500, 600, 660, 760, 900, 1040], [325, 345, 385, 492, 522, 540, 552, 590])


def hair(bv, bw):
    # The shell: closed round the crown, open under the fringe, long behind.
    rows = np.concatenate([np.array([68, 70, 74, 80, 88, 98, 110, 125]), np.arange(140, 1033, 12.0)])
    nu = 72
    t = at(SHELL, rows)
    a = np.linspace(-PI_, PI_, nu, endpoint=False)
    mid = np.where(rows <= 300, (t[:, 1] + t[:, 2]) / 2, MID(rows))
    A, _ = np.meshgrid(a, rows)
    front = np.cos(A) > 0
    zf = np.where((rows <= 300)[:, None], mid[:, None] - (mid - t[:, 1])[:, None] * np.cos(A), mid[:, None] - 60 * np.cos(A) ** 1.0)
    zz = np.where(front, zf, mid[:, None] - (t[:, 2] - mid)[:, None] * np.cos(A))
    x = t[:, 0, None] * np.sign(np.sin(A)) * np.abs(np.sin(A)) ** 0.9
    v = np.stack([x * S, np.broadcast_to(Y(rows)[:, None], x.shape), Z(zz)], -1).reshape(-1, 3)
    f = quads(nu, len(rows), True)
    r, ang = row(v[:, 1]), np.abs(A).ravel()
    both = lambda q: np.tile((q[: len(q) // 2] + q[len(q) // 2 :]) / 2, 2)
    fr, fa = both(r[f].mean(1)), both(ang[f].mean(1))
    f = f[(fr < 345) | (fa > np.radians(92))]
    f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1) - 0.02, Z(np.interp(row(v[f][..., 1].mean(1)), rows, mid))], 1))
    c = v[f].mean(1)
    rc = both(row(c[:, 1]))
    round_ = both(fa_of(v, f))
    lay = facing(v, f, "hairfront", "hairside", "hairback", (1.0, 0.8, 1.15))
    lay = np.where((lay == "hairside") & (rc > 425), "hairlow", lay)
    lay = np.where(rc > 600, "hairback", lay)
    lay = np.where((lay == "hairfront") & (rc > 235) & (round_ > 0.9), "hairside", lay)
    lay = np.where((lay == "hairfront") & (rc > 310), "hairside", lay)
    cap = len(v)
    v = np.concatenate([v, [[0, Y(66.5), Z(345)]]])
    top = np.stack([np.arange(nu), (np.arange(nu) + 1) % nu, np.full(nu, cap)], 1)
    top = outward(v, top, P(0, Y(90), Z(345)))
    f, lay = np.concatenate([f, top]), np.concatenate([lay, np.full(nu, "navy", object)])
    # Five chains across the back, from the nape down.
    cols = np.radians([75, 122, 180, 238, 285])
    names = []
    for i, q in enumerate(cols):
        pts = []
        for ro in (440, 560, 680, 800, 920, 1030):
            h = at(SHELL, np.array([float(ro)]))[0]
            m = MID(ro)
            zq = m - (h[2] - m) * math.cos(q) if math.cos(q) < 0 else m - 60 * math.cos(q)
            pts.append(P(h[0] * math.sin(q) * S, Y(ro), Z(zq)))
        names.append(chain(f"LongHair_{i}_", pts, "Bip_C_Head"))

    def held(v):
        w = W(len(v))
        r = row(v[:, 1])
        h = at(SHELL, r)
        m = MID(r)
        q = np.arctan2(v[:, 0] / S / np.maximum(h[:, 0], 1), -(v[:, 2] / S + CZ - m) / np.maximum(h[:, 2] - m, 1)) % math.tau
        g = np.interp(q, cols, np.arange(5))
        i = np.minimum(g.astype(int), 3)
        k = g - i
        d = np.interp(r, [420, 500, 620, 740, 860, 980], [0, 1, 2, 3, 4, 5])
        j = np.minimum(d.astype(int), 4)
        u = d - j
        for col, kc in ((i, 1 - k), (i + 1, k)):
            for jj, kj in ((j, 1 - u), (j + 1, u)):
                # Joint 0 of a column is the head's until the hair leaves it.
                for ci in range(5):
                    for q_ in range(6):
                        on = (col == ci) & (jj == q_)
                        if on.any():
                            w.w[on, NAMES.index("Bip_C_Head" if q_ == 0 else names[ci][q_ - 1])] += (kc * kj)[on]
        return w

    # Where nothing is cut out it is solid, with ink round it.
    rows_ = np.concatenate([rc, np.full(nu, 67.0)])
    zc = v[f].mean(1)[:, 2] / S + CZ
    zc = np.concatenate([both(zc[:-nu]), np.full(nu, 345.0)])
    solid = (rows_ < 185) | (rows_ < 700) & ((zc > 400) | (rows_ > 345))
    # Its edge sweeps from the temple back over the ear.
    hn = normals(v, f)
    pa = np.concatenate([ang, [0.0]])
    sweep = lambda v, a: np.maximum(np.interp(row(v[:, 1]), [262, 285, 312, 330], [18, 6, -4, -40]), np.degrees(a) - np.interp(row(v[:, 1]), [262, 330], [90, 97]))
    v, hn, f, (lay, solid) = cut_along(v, np.concatenate([hn, pa[:, None]], 1), f, [lay, solid], sweep(v, pa))
    hn, pa = unit(hn[:, :3]), hn[:, 3]
    on = sweep(np.stack([v[f][..., i].mean(1) for i in range(3)], 1), pa[f].mean(1)) > 0
    f, lay, solid = f[on], lay[on], solid[on]
    hw = held(v).done()
    put("hair", v, f[solid], lay[solid], hw, n=hn)
    put("haircut", v, f[~solid], lay[~solid], hw, "cut", n=hn, outline=False)
    # Its blue inside.
    g = f[(row(v[f][..., 1].mean(1)) > 320) & (row(v[f][..., 1].mean(1)) < 900)]
    n = normals(v, f)
    vi = v - n * 0.006
    put("inside", vi, g[:, ::-1], "inner", held(vi).done(), outline=False)
    LAYERS_UV["inside"] = lambda q: np.stack([(np.arctan2(q[:, 0], q[:, 2]) / math.tau * 4) % 1, np.clip((row(q[:, 1]) - 300) / 730, 0, 1)], 1)
    # The two locks before the ears.
    ro = np.arange(196, 765, 10.0)
    for s, sg, tab, ro in (("R", 1, LOCK, ro), ("L", -1, LOCK, ro), ("Ro", 1, LOCK2, np.arange(288, 586, 9.0)), ("Lo", -1, LOCK2, np.arange(288, 586, 9.0)), ("Rt", 1, TEMPLE, np.arange(180, 399, 6.0)), ("Lt", -1, TEMPLE, np.arange(180, 399, 6.0))):
        t = at(tab, ro)
        for i, q in enumerate(ro):
            on = (np.abs(bv[:, 0] - sg * t[i, 0] * S) < 22 * S) & (np.abs(row(bv[:, 1]) - q) < 14)
            if tab is LOCK and q > 455 and on.any():
                t[i, 1] = min(t[i, 1], bv[on, 2].min() / S + CZ - t[i, 3] - 9)
        t[:, 1] = np.convolve(np.pad(t[:, 1], 3, "edge"), np.ones(7) / 7, "valid")
        a = np.linspace(0, math.tau, 14, endpoint=False)
        x = sg * (t[:, 0, None] + t[:, 2, None] * np.sin(a)[None])
        z = t[:, 1, None] - t[:, 3, None] * np.cos(a)[None]
        v = np.stack([x * S, np.broadcast_to(Y(ro)[:, None], x.shape), Z(z)], -1).reshape(-1, 3)
        f = quads(14, len(ro), True)
        cen = np.repeat(np.stack([sg * t[:, 0] * S, Y(ro), Z(t[:, 1])], 1), 14, 0)
        f = outward(v, f, cen[f].mean(1))
        nm = chain(f"FrontHair_{s}_", [P(sg * np.interp(q, ro, t[:, 0]) * S, Y(q), Z(np.interp(q, ro, t[:, 1]))) for q in ((330, 440, 550, 650, 760) if tab is LOCK else (300, 380, 450, 520, 585) if tab is LOCK2 else (250, 290, 330, 365, 402))], "Bip_C_Head")
        d = np.interp(row(v[:, 1]), [330, 400, 500, 600, 710] if tab is LOCK else [300, 345, 415, 485, 550] if tab is LOCK2 else [250, 275, 310, 345, 385], [0, 1, 2, 3, 4])
        w = W(len(v))
        j = np.minimum(d.astype(int), 3)
        for q in range(5):
            w.w[:, NAMES.index("Bip_C_Head" if q == 0 else nm[q - 1])] += np.where(j == q, 1 - (d - j), 0) + np.where(j + 1 == q, d - j, 0)
        put("lock" + s, v, f, facing(v, f, "lockfront", "lockside", "navy", (1.0, 0.9, 1.0)) if tab is LOCK else "navy", w.done())


PI_ = math.pi
LAYERS_UV = {}


def fa_of(v, f):
    c = v[f].mean(1)
    return np.abs(np.arctan2(c[:, 0], -(c[:, 2] - Z(323))))


# ------------------------------------------------ the coat


def coat(bv, bw):
    arms = bw[:, [i for i, n in enumerate(BONES) if "Arm" in n]].sum(1) > 0.5
    NV, NU = 70, 61
    hem = lambda k: np.interp(np.abs(k), [0, 0.45, 0.72, 1], [2152, 2125, 2108, 2242])  # k: 0 the middle of the back, 1 the front edge

    def surface(k, r, off=0.0):
        """k -1..1 round the back, from its right front edge to its left."""
        t = at(COAT, r)
        q = np.abs(k)
        b = np.clip(q / 0.62, 0, 1) * PI_ / 2
        e = np.clip((q - 0.62) / 0.38, 0, 1) * PI_ / 2
        xe, ze, xs, zs, zb = t.T
        x = np.where(q < 0.62, xs * np.sin(b) ** 0.86, xe + (xs - xe) * np.cos(e))
        z = np.where(q < 0.62, zs + (zb - zs) * np.cos(b) ** 0.86, zs - (zs - ze) * np.sin(e))
        return np.stack([-np.sign(k) * x * S * -1, Y(r), Z(z)], -1)

    ks = np.linspace(-1, 1, NU)
    vs = np.linspace(0, 1, NV)
    K, V = np.meshgrid(ks, vs)
    R_ = 660 + V * (hem(K) - 660)
    v = surface(K.ravel(), R_.ravel())
    f = quads(NU, NV, False)
    f = outward(v, f, np.stack([np.zeros(len(f)), v[f][..., 1].mean(1), np.full(len(f), Z(330))], 1))
    lay = by_column(facing(v, f, "panelfront", "panelside", "panelback", (1.25, 1.0, 1.1)), NU - 1)
    # Eight chains, sewn on at the belt.
    cols = np.linspace(-1, 1, 8)
    names = [chain(f"Coat_{i}_", [surface(np.array([q]), np.array([float(ro)]))[0] for ro in (1110, 1340, 1570, 1800, 2030, 2200)], "Bip_C_Hips") for i, q in enumerate(cols)]

    def held(v, k):
        r = row(v[:, 1])
        d = np.interp(r, [1110, 1225, 1455, 1685, 1915, 2130], [0, 1, 2, 3, 4, 5])
        g = np.interp(k, cols, np.arange(8))
        i = np.minimum(g.astype(int), 6)
        u = g - i
        w = W(len(v))
        j = np.minimum(d.astype(int), 4)
        up = 1 - np.clip(d, 0, 1)
        trunk = [("Bip_C_UpperChest", 760), ("Bip_C_Chest", 920), ("Bip_C_Spine", 1020), ("Bip_C_Hips", 1110)]
        h = np.array([q for _n, q in trunk], float)
        gg = np.interp(r, h, np.arange(4))
        for q, (n, _r) in enumerate(trunk):
            w.w[:, NAMES.index(n)] += up * np.clip(1 - np.abs(gg - q), 0, 1)
        for ci in range(8):
            kc = np.where(i == ci, 1 - u, 0) + np.where(i + 1 == ci, u, 0)
            for q in range(1, 6):
                kj = np.where(j == q, 1 - (d - j), 0) + np.where(j + 1 == q, d - j, 0)
                w.w[:, NAMES.index(names[ci][q - 1])] += kc * kj
        return w

    k = K.ravel()
    put("coat", v, f, lay, held(v, k).done())
    n = normals(v, f)
    vi = v - n * 0.004
    put("lining", vi, f[:, ::-1], "lining", held(vi, k).done(), outline=False)
    LAYERS_UV["lining"] = lambda q: np.stack([np.full(len(q), 0.5), np.clip((row(q[:, 1]) - 700) / 1500, 0, 1)], 1)
    # The belt at its back.
    kb = np.linspace(-0.62, 0.62, 41)
    KB, RB = np.meshgrid(kb, [1046, 1048, 1075, 1102, 1104])
    drop = 34 * (np.abs(KB) / 0.62) ** 2
    vb = surface(KB.ravel(), (RB + drop).ravel())
    nb = unit(np.stack([vb[:, 0], np.zeros(len(vb)), vb[:, 2] - Z(330)], 1))
    vb = vb + nb * np.repeat([0.0, 0.008, 0.009, 0.008, 0.0], 41)[:, None]
    fb = quads(41, 5, False)
    fb = outward(vb, fb, P(0, Y(1075), Z(330)))
    put("coatbelt", vb, fb, facing(vb, fb, "panelfront", "panelside", "panelback"), held(vb, KB.ravel()).done())
    for s, sg in (("L", -1), ("R", 1)):
        side = "coatside" if s == "L" else "coatback"
        out = [("sleeve", SLEEVE, np.arange(648, 1153, 9.0), 0), ("cuff", CUFF, np.array([1149, 1152, 1160, 1180, 1200, 1225, 1245, 1256, 1262.0]), 0)]
        if s == "L":
            band = [[748, 258, 60, 338, 516], [757, 259, 72, 330, 520], [830, 270, 74, 326, 522], [896, 276, 70, 332, 518], [906, 276, 60, 340, 512]]
            out.append(("band", band, np.array([748, 750, 757, 775, 800, 830, 860, 880, 896, 903, 906.0]), 0))
        for name, tab, ro, _ in out:
            v = rings(tab, ro, 28, sign=sg, square=1.08).reshape(-1, 3)
            t = at(tab, ro)
            if name != "sleeve":
                # Cuff and band lie square to the arm: lower toward the body, as they are drawn.
                q = (v[:, 0] * sg / S - np.repeat(t[:, 0], 28)) / 80
                v[:, 1] += -q * 0 + (-0.012 if name == "band" else 0.010) * q * -1
            cen = np.repeat(np.stack([sg * t[:, 0] * S, Y(ro), Z((t[:, 2] + t[:, 3]) / 2)], 1), 28, 0)
            f = quads(28, len(ro), True)
            f = outward(v, f, cen[f].mean(1))
            # Round the arm: the front drawing, then the side's with all that is sewn on, then the back's. Each a little drawn in, clear of its own ink edge.
            col = (np.arange(len(f)) % 28 + 0.5) / 28 * 360  # 0 the front, 90 outward
            if s == "L":
                pick = np.where((col > 38) & (col < 152), "side", np.where((col >= 152) & (col < 270), "back", "front")).astype(object)
            else:
                pick = np.where((col > 90) & (col < 270), "back", "front").astype(object)
            if name == "band":
                pick = np.where((col > 350) | (col > 200), "plain", "side").astype(object)
            small = cen + (v - cen) * ((0.86, 1, 0.86) if s == "L" else (0.74, 1, 0.74))
            if name == "band":
                # Once round at its own size: the skull looks outward, the cross to the front.
                ang = np.tile(np.arange(28) / 28 * math.tau, len(ro))
                small[:, 2] = Z(428) + (ang - math.pi / 2) * 84 * S
            for q in ("front", "side", "back"):
                src = LAYERS["bandside" if name == "band" else "coat" + q]
                x0, y0, x1, y1 = src["box"]
                key_ = f"{name}{s}{q}"
                LAYERS[key_] = src
                LAYERS_UV[key_] = ("given", (look(q, small) - (x0, y0)) / (x1 - x0, y1 - y0))
            lay = np.array(["bandplain" if q == "plain" else f"{name}{s}{q}" for q in pick], object)
            w = near(v, bv, bw, 8, arms & (np.sign(bv[:, 0]) == sg))
            put(name + s, v, f, lay, w.done())
            if name == "cuff":
                vi = cen + (v - cen) * (0.93, 1, 0.93)
                put("cuffin" + s, vi, f[:, ::-1], "lining", w.done(), outline=False)
        # The collar, fallen off the shoulders: an upper line and a free edge, right round to the back.
        #      from the middle, side view, row
        T = [[166, 268, 905], [178, 284, 850], [190, 300, 785], [210, 345, 690], [240, 405, 618], [246, 455, 598], [222, 478, 606], [150, 486, 634], [0, 488, 650]]
        O = [[167, 262, 910], [212, 268, 838], [262, 288, 768], [330, 322, 738], [378, 392, 712], [374, 466, 700], [300, 505, 722], [180, 506, 742], [0, 508, 752]]
        t = np.linspace(0, 1, 49)
        cr = lambda q: np.stack([np.interp(t, np.linspace(0, 1, 9), np.array(q, float)[:, i]) for i in range(3)], 1)
        sm = lambda q: np.array([np.convolve(np.pad(q[:, i], 3, "edge"), np.ones(7) / 7, "valid") for i in range(3)]).T
        a, b = sm(cr(T)), sm(cr(O))
        u = np.linspace(0, 1, 9)
        g = a[None] * (1 - u)[:, None, None] + b[None] * u[:, None, None]
        # It rolls over: high before it falls.
        roll = np.sin(u * PI_) * 16 * np.interp(t, [0, 0.25, 1], [0.1, 1, 1])[:, None]
        g[..., 2] -= roll.T
        out_ = np.stack([g[..., 0], g[..., 1] - 440], -1)
        g[..., :2] += (out_ / np.maximum(np.linalg.norm(out_, axis=-1, keepdims=True), 1)) * roll.T[..., None] * 0.6
        v = np.stack([sg * g[..., 0] * S, Y(g[..., 2]), Z(g[..., 1])], -1).reshape(-1, 3)
        f = quads(49, 9, False)
        f = outward(v, f, np.stack([np.full(len(f), sg * 170 * S), v[f][..., 1].mean(1) - 0.03, np.full(len(f), Z(420))], 1))
        w = near(v, bv, bw, 10, np.sign(bv[:, 0]) == sg)
        # Where the two halves meet behind, both are the chest's.
        mid = 1 - smooth(np.abs(v[:, 0]) / S, 60, 190)
        w.w *= (1 - mid)[:, None]
        w.add("Bip_C_UpperChest", mid)
        put("collar" + s, v, f, by_column(facing(v, f, "coatfront", "coatside" if s == "L" else "coatback", "coatback", (1.1, 1.0 if s == "L" else 0.0, 1.0)), 48), w.done())
        vi = v - normals(v, f) * 0.004
        put("collarin" + s, vi, f[:, ::-1], "lining", w.done(), outline=False)


# ------------------------------------------------ boots, belts, the holster


def gear(bv, bw):
    for s, sg in (("L", -1), ("R", 1)):
        ro = np.array([1998, 2003, 2012, 2030, 2060, 2100, 2150, 2200, 2240, 2265, 2280, 2290, 2302, 2312, 2328, 2345, 2362, 2380, 2395, 2410, 2424, 2436, 2445, 2452, 2461, 2470, 2478, 2486, 2496, 2510, 2525, 2540, 2552.0])
        sq = np.interp(ro, [2300, 2440], [1.0, 1.25])
        v = np.concatenate([rings(BOOT, ro[i : i + 1], 36, sign=sg, square=q) for i, q in enumerate(sq)])
        t = at(BOOT, ro)
        # The heel is narrower than the toe.
        zz = v[..., 2] / S + CZ
        thin = 1 - 0.22 * smooth(zz, 300, 430) * smooth(ro, 2400, 2480)[:, None]
        v[..., 0] = sg * t[:, 0, None] * S + (v[..., 0] - sg * t[:, 0, None] * S) * thin
        v = v.reshape(-1, 3)
        f = quads(36, len(ro), True)
        cen = np.repeat(np.stack([sg * t[:, 0] * S, Y(ro), Z((t[:, 2] + t[:, 3]) / 2)], 1), 36, 0)
        f = outward(v, f, cen[f].mean(1))
        lay = facing(v, f, "bootfront", "bootside", "bootback", (1.0, 1.05, 1.0))
        n = normals(v, f)[f].mean(1)
        lay = np.where(n[:, 1] > 0.55, "bootfront", lay)
        base = len(v)
        v = np.concatenate([v, [[sg * 94 * S, 0.0, Z(290)]]])
        i = np.arange(36) + (len(ro) - 1) * 36
        cap = np.stack([i, np.roll(i, -1), np.full(36, base)], 1)
        cap = outward(v, cap, P(sg * 94 * S, 0.1, Z(290)))
        f, lay = np.concatenate([f, cap]), np.concatenate([lay, np.full(36, "black", object)])
        r, z = row(v[:, 1]), v[:, 2] / S + CZ
        w = W(len(v))
        foot = smooth(r, 2290, 2400)
        toe = smooth(-z, -232, -192) * foot
        w.add(f"Bip_{s}_LowerLeg", 1 - foot).add(f"Bip_{s}_Foot", foot - toe).add(f"Bip_{s}_ToeBase", toe)
        put("boot" + s, v, f, lay, w.done())
    trunk = bw[:, [i for i, n in enumerate(BONES) if any(q in n for q in ("Arm", "Hand", *FINGERS))]].sum(1) < 0.05

    def girdle(name, ro, off, layer_, table, nu=56, sg=1, tilt=0.0, only=trunk, back="black", reach=999):
        t = np.array(table, float)
        half = 1 if t.shape[1] == 4 else 2
        t = t.copy()
        t[:, half] += off
        t[:, half + 1] -= off
        t[:, half + 2] += off
        lip = np.concatenate([ro[:1], ro, ro[-1:]])
        v = rings(t, lip.astype(float), nu, sign=sg)
        inn = rings(np.array(table, float), lip.astype(float), nu, sign=sg)
        v[0], v[-1] = inn[0], inn[-1]
        v = v.reshape(-1, 3)
        x = v[:, 0] * sg / S
        if half == 2:
            x = x - np.repeat(at(table, lip)[:, 0], nu)
        v[:, 1] += -tilt * x * S
        f = quads(nu, len(lip), True)
        middle = 0.0 if half == 1 else sg * float(np.interp(lip.mean(), t[:, 0], t[:, 1])) * S
        cen = np.stack([np.full(len(f), middle), v[f][..., 1].mean(1), np.full(len(f), Z(295))], 1)
        f = outward(v, f, cen)
        n = normals(v, f)[f].mean(1)
        both_ = lambda q: np.tile((q[: len(q) // 2] + q[len(q) // 2 :]) / 2, 2)
        put(name, v, f, np.where((n[:, 2] < 0.1) & (both_(np.abs(v[f].mean(1)[:, 0])) / S < reach), layer_, back).astype(object), near(v, bv, bw, 6, only).done())

    girdle("band", np.array([806, 827, 847.0]), 6, "raw", TRUNK)
    girdle("belt", np.array([1098, 1132, 1168.0]), 8, "raw", TRUNK, reach=170, back="beltplain")
    leftleg = trunk & (bv[:, 0] < 0) & (row(bv[:, 1]) > 1330)
    girdle("strap", np.array([1428, 1455, 1482.0]), 5, "raw", LEG, 32, -1, -0.16, leftleg)

    def prism(name, outline, x0, x1, face="rawside", bevel=5):
        """A flat thing on the left thigh, cut out along its outline in the side view."""
        q = np.array(outline, float)
        c = q.mean(0)
        inner = c + (q - c) * (1 - 2 * bevel / np.ptp(q, axis=0).min())
        yy = lambda p: Y((p[:, 1] - 59) / 0.994 + TOP)
        n = len(q)
        v = np.concatenate([np.stack([np.full(n, -x0 * S), yy(q), Z(q[:, 0])], 1), np.stack([np.full(n, -(x1 - bevel) * S), yy(q), Z(q[:, 0])], 1), np.stack([np.full(n, -x1 * S), yy(inner), Z(inner[:, 0])], 1), [[-x1 * S, yy(c[None])[0], Z(c[0])]]])
        f = quads(n, 3, True)
        i = np.arange(n)
        f = np.concatenate([f, np.stack([2 * n + i, 2 * n + (i + 1) % n, np.full(n, 3 * n)], 1)])
        f = outward(v, f, P(-(x0 + x1) / 2 * S, yy(c[None])[0], Z(c[0])))
        # Every face keeps its own flat light.
        vv, ff = v[f].reshape(-1, 3), np.arange(len(f) * 3).reshape(-1, 3)
        nn = normals(vv, ff)[ff].mean(1)
        lay = np.where(np.abs(nn[:, 0]) > 0.45, face, "black").astype(object)
        w = W(len(vv)).add("Bip_L_UpperLeg", 1.0)
        put(name, vv, ff, lay, w.done())

    prism("holster", [(258, 1296), (262, 1240), (272, 1216), (304, 1216), (312, 1240), (314, 1292), (322, 1330), (336, 1420), (334, 1500), (318, 1558), (296, 1584), (276, 1572), (268, 1520), (262, 1420), (254, 1340)], 205, 252)
    prism("pouch", [(344, 1402), (392, 1402), (398, 1480), (394, 1568), (346, 1568), (340, 1480)], 200, 236)
    # From the belt down to the holster.
    path = [(578, 1176), (606, 1206), (640, 1254), (676, 1298), (700, 1326)]
    wide = 25
    q = np.array(path, float)
    d = unit(np.gradient(q, axis=0))
    side = np.stack([-d[:, 1], d[:, 0]], 1)
    rowsv = []
    for k in (-1, -0.8, 0, 0.8, 1):
        p_ = q + side * k * wide
        x, r = p_[:, 0] - CX, p_[:, 1]
        l = at(LEG, r)
        hx = np.clip((x - l[:, 0]) / l[:, 1], -0.97, 0.97)
        zf = (l[:, 2] + l[:, 3]) / 2 - (l[:, 3] - l[:, 2]) / 2 * np.sqrt(1 - hx ** 2)
        lift = 9 if abs(k) < 1 else -2
        rowsv.append(np.stack([-(x + np.maximum(hx, 0) * lift) * S, Y(r), Z(zf - lift)], 1))
    v = np.concatenate(rowsv)
    f = quads(len(q), 5, False)
    f = outward(v, f, P(-120 * S, Y(1250), Z(300)))
    put("drop", v, f, "raw", near(v, bv, bw, 6, trunk & (bv[:, 0] < 0)).done())


# ------------------------------------------------ the face


def face():
    mesh = next(m for m in J["meshes"] if m["name"].startswith("Face"))
    prims = {J["materials"][p["material"]]["name"].split("_00_", 1)[-1] + str(i): p for i, p in enumerate(mesh["primitives"])}
    one = mesh["primitives"][0]
    v = acc(one["attributes"]["POSITION"]).astype(float)
    morph = np.stack([acc(t["POSITION"]).astype(float) for t in one["targets"]])
    jn, w = acc(one["attributes"]["JOINTS_0"]).astype(int), acc(one["attributes"]["WEIGHTS_0"]).astype(float)
    node = next(i for i, n in enumerate(J["nodes"]) if n.get("mesh") == J["meshes"].index(mesh))
    joints = J["skins"][J["nodes"][node]["skin"]]["joints"]
    tri = {k: acc(p["indices"]).reshape(-1, 3).astype(int) for k, p in prims.items()}
    skin = [k for k in tri if "Face_00_SKIN" in k or k.startswith("Face_00_SKIN") or "SKIN" in k]
    skin.sort(key=lambda k: -len(tri[k]))
    raise_ = lambda q: q + HEADUP
    # How wide the head is at each height, before and as drawn.
    q = raise_(v[np.unique(tri[skin[0]])])
    r = row(q[:, 1])
    drawn = [[200, 104], [313, 101], [345, 98], [360, 95.5], [387, 83], [405, 70], [424, 46], [438, 25], [448, 6]]
    now = np.array([[k, np.abs(q[np.abs(r - k) < 7, 0]).max() / S] for k in range(205, 446, 10)])
    print("face, row: as it was, as drawn", [(int(k), int(h), int(np.interp(k, *np.array(drawn, float).T))) for k, h in now[::3]])

    def warp(p):
        p = raise_(p)
        rr = row(p[..., 1])
        k = np.interp(rr, *np.array(drawn, float).T) / np.interp(rr, now[:, 0], now[:, 1])
        k = 1 + (np.clip(k, 0.8, 1.25) - 1) * smooth(rr, 200, 330) * (1 - smooth(rr, 446, 452)) * (1 - smooth(p[..., 2], -0.02, 0.02))
        out = p * np.stack([k, np.ones_like(k), np.ones_like(k)], -1)
        # The eyes as low as they are drawn, their middle where it is drawn.
        ey, ex = 1.5505, 0.0415
        g = np.exp(-(((np.abs(out[..., 0]) - ex) / 0.036) ** 4) - ((out[..., 1] - 1.549) / 0.028) ** 4)
        out[..., 1] += g * ((ey - 1.549) - (out[..., 1] - 1.549) * 0.2)
        # Fuller cheeks: at three quarters the far one is round, not a straight line to the chin.
        g = np.exp(-(((np.abs(out[..., 0]) - 0.050) / 0.022) ** 2) - ((out[..., 1] - 1.512) / 0.024) ** 2) * (out[..., 2] < 0)
        out[..., 2] -= g * 0.0055
        return out

    v1 = warp(v)
    m1 = np.stack([warp(v + d) - v1 for d in morph])
    names = [J["nodes"][j]["name"][2:] for j in joints]
    full = W(len(v))
    for k in range(4):
        idx = np.array([NAMES.index(n) if n in NAMES else NAMES.index("Bip_C_Head") for n in names])[jn[:, k]]
        np.add.at(full.w, (np.arange(len(v)), idx), w[:, k])

    def piece(name, f, layers, material, verts=None, wts=None, n=None, m=None, outline=True):
        used, inv = np.unique(f, return_inverse=True)
        src = W(len(used))
        src.w = (full.w if wts is None else wts)[used]
        put(name, (v1 if verts is None else verts)[used], inv.reshape(-1, 3), layers, src.done(), material, None if n is None else n[used], (m1 if m is None else m)[:, used], outline)

    # Skin, lit as one smooth egg.
    f = tri[skin[0]]
    n = normals(v1, f)
    egg = unit(v1 - P(0, 1.56, 0.02))
    n = unit(n * 0.35 + egg * 0.65)
    c, nf = v1[f].mean(1), normals(v1, f)[f].mean(1)
    piece("face", f, np.where((nf[:, 2] < -0.12) & (row(c[:, 1]) > 215), "face", "skin").astype(object), "face", n=n)
    f = tri[skin[1]]
    ears = v1.copy()
    on = np.unique(f)
    sgn = np.sign(ears[on, 0])
    ears[on, 0] = sgn * (0.092 + (np.abs(ears[on, 0]) - 0.092) * 0.95 - 0.001)
    ears[on, 1] += 0.012
    nf = normals(ears, f)[f].mean(1)
    piece("ears", f, np.where(np.abs(nf[:, 0]) > 0.3, "ear", "skin").astype(object), "face", ears)
    lay = lambda key: next(k for k in tri if key in k)
    f = tri[lay("EyeWhite")]
    piece("white", f, "white", "eye")
    LAYERS_UV["white"] = lambda q: np.stack([np.full(len(q), 0.5), np.clip((row(q[:, 1]) - 294) / 32, 0, 1)], 1)
    # The iris: smaller than the base's, its picture the drawing's.
    f = tri[lay("EyeIris")]
    iris = v1.copy()
    on = np.unique(f)
    for sgn in (-1, 1):
        k = on[np.sign(iris[on, 0]) == sgn]
        mid = (iris[k].min(0) + iris[k].max(0)) / 2
        ext = np.ptp(iris[k], axis=0) / 2
        iris[k, 0] = sgn * 0.0408 + (iris[k, 0] - mid[0]) / ext[0] * 0.0128
        iris[k, 1] = 1.5520 + (iris[k, 1] - mid[1]) / ext[1] * 0.0136
    piece("iris", f, "iris", "lash", iris, m=m1 * 0)
    LAYERS_UV["iris"] = lambda q: np.stack([0.5 - (q[:, 0] - np.sign(q[:, 0]) * 0.0408) / 0.0128 * (19.5 / 46), (23.0 / 47) - (q[:, 1] - 1.5520) / 0.0136 * (20.5 / 47)], 1)
    # The mouth keeps its own picture.
    f = tri[lay("FaceMouth")]
    img = J["images"][J["textures"][J["materials"][mesh["primitives"][0]["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
    bv_ = J["bufferViews"][img["bufferView"]]
    pic = Image.open(io.BytesIO(BIN[bv_.get("byteOffset", 0) : bv_.get("byteOffset", 0) + bv_["byteLength"]])).convert("RGBA").resize((256, 256))
    LAYERS["mouth"] = dict(view=None, box=(0, 0, 256, 256), img=np.asarray(pic).astype(float))
    uv0 = acc(one["attributes"]["TEXCOORD_0"]).astype(float)
    used = np.unique(f)
    LAYERS_UV["mouth"] = ("given", uv0[used])
    piece("mouth", f, "mouth", "eye")

    # Lashes and brows are drawn on a card that lies on the lids and goes with them.
    def card(name, box, step, source, lift):
        x0, y0, x1, y1 = box
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1, step), np.arange(y0, y1 + 1, step))
        nu, nv = gx.shape[1], gx.shape[0]
        src = np.unique(np.concatenate([tri[lay(k)] for k in source]))
        for sgn in (1, -1):
            px = (gx.ravel() - 367) / 1.087 * S * -1  # her right eye is the picture's left one
            x = px if sgn == 1 else -px
            y = Y((gy.ravel() - 333) / 1.087 + TOP)
            pick = src[np.sign(v1[src, 0]) == np.sign(x.mean())]
            d = (x[:, None] - v1[pick, 0][None]) ** 2 + (y[:, None] - v1[pick, 1][None]) ** 2
            ix = np.argpartition(d, 6, 1)[:, :6]
            k = 1 / (np.take_along_axis(d, ix, 1) + 2e-7)
            k /= k.sum(1, keepdims=True)
            z = (v1[pick, 2][ix] * k).sum(1) - lift
            vv = np.stack([x, y, z], 1)
            mm = (m1[:, pick][:, ix] * k[None, ..., None]).sum(2)
            f = quads(nu, nv, False)
            f = outward(vv, f, P(x.mean(), y.mean(), 0.05))
            LAYERS_UV[name + str(sgn)] = ("given", np.stack([(gx.ravel() - x0) / (x1 - x0), (gy.ravel() - y0) / (y1 - y0)], 1))
            LAYERS[name + str(sgn)] = LAYERS[name]
            put(name + str(sgn), vv, f, name + str(sgn), W(len(vv)).add("Bip_C_Head", 1.0).done(), "lash", morph=mm, outline=False)

    card("lash", LAYERS["lash"]["box"], 3, ("FaceEyeline", "FaceEyelash"), 0.0022)
    card("brow", LAYERS["brow"]["box"], 5, ("FaceBrow",), 0.0015)
    # The skull behind, under the hair.
    body_ = next(m for m in J["meshes"] if m["name"].startswith("Body"))
    p = [p for p in body_["primitives"] if "Body_00_SKIN" in J["materials"][p["material"]]["name"]][3]
    sv, sf = acc(p["attributes"]["POSITION"]).astype(float) + HEADUP, acc(p["indices"]).reshape(-1, 3).astype(int)
    used, inv = np.unique(sf, return_inverse=True)
    put("skull", sv[used], inv.reshape(-1, 3), "navy", W(len(used)).add("Bip_C_Head", 1.0).done(), outline=False)


# ---------------------------------------------------------------- 4 the sheet packed, the T pose, the file

SHEET = 4096


def pack():
    seen, order = {}, []
    for n, l in LAYERS.items():
        if id(l) in seen:
            continue
        seen[id(l)] = n
        order.append(l)
    # The face first, in the right half: the game paints blushes on the left of a skin's sheet.
    sheet = np.zeros((SHEET, SHEET, 4), np.uint8)
    x = y = high = 0
    order.sort(key=lambda l: -l["img"].shape[0])
    for l in order:
        h, w = l["img"].shape[:2]
        if x + w + 8 > SHEET:
            x, y, high = 0, y + high + 8, 0
        if l is LAYERS["face"] or l is LAYERS["skin"] or l is LAYERS["ear"]:
            continue
        l["at"] = (x, y)
        sheet[y : y + h, x : x + w] = l["img"]
        x, high = x + w + 8, max(high, h)
    y += high + 8
    x = SHEET // 2 + 8
    for k in ("face", "skin", "ear"):
        h, w = LAYERS[k]["img"].shape[:2]
        LAYERS[k]["at"] = (x, y)
        sheet[y : y + h, x : x + w] = LAYERS[k]["img"]
        x += w + 8
    print("sheet used to row", y + 300)
    assert y + 300 < SHEET
    return sheet


LIMIT = dict(
    body=[[440, 60], [500, 90], [520, 138], [600, 138], [700, 146], [790, 128], [850, 104], [900, 98], [1000, 126], [1050, 150], [1110, 184], [1200, 206], [1300, 214], [1400, 220], [1600, 178], [1700, 160], [1780, 150], [1900, 170], [2576, 174]],
    raw=[[790, 132], [860, 132], [1090, 168], [1180, 168], [1230, 260], [2576, 260]],
)


def places(layer_, v, given):
    l = LAYERS[layer_]
    x0, y0, x1, y1 = l["box"]
    w, h = l["img"].shape[1], l["img"].shape[0]
    if given is not None:
        q = given * (w, h)
    elif layer_ in LAYERS_UV:
        q = LAYERS_UV[layer_](v) * (w, h)
    elif l["view"] == "rows":
        q = np.stack([np.full(len(v), w / 2), row(v[:, 1]) - y0], 1)
    elif l["view"] is None:
        q = np.full((len(v), 2), 0.5) * (w, h)
    else:
        q = look(l["view"], v)
        if layer_ in LIMIT:
            # Round the side the last clean column goes on.
            far = np.interp(q[:, 1], *np.array(LIMIT[layer_], float).T)
            q[:, 0] = CX + np.clip(q[:, 0] - CX, -far, far)
        q = (q - (x0, y0)) * l.get("zoom", 1)
    return (np.clip(q, 1.5, (w - 1.5, h - 1.5)) + l["at"]) / SHEET


def write():
    sheet = pack()
    order = [n for n in NAMES]
    A = np.stack([BEND[n] for n in order])
    t = np.stack([POSED[n] - BEND[n] @ TPOSE[n] for n in order])
    groups = {}
    for p in PARTS:
        ids, ww = p["w"]
        M = (A[ids] * ww[..., None, None]).sum(1)
        T = (t[ids] * ww[..., None]).sum(1)
        inv = np.linalg.inv(M)
        rest = np.einsum("nij,nj->ni", inv, p["v"] - T)
        nrm = unit(np.einsum("nij,nj->ni", inv, p["n"]))
        for lay in dict.fromkeys(p["layers"]):
            f = p["f"][p["layers"] == lay]
            used, ix = np.unique(f, return_inverse=True)
            fn = LAYERS_UV.get(lay)
            given = fn[1][used] if isinstance(fn, tuple) else None
            g = groups.setdefault(p["material"], dict(v=[], n=[], uv=[], j=[], w=[], f=[], m=[], base=0))
            g["v"].append(rest[used]); g["n"].append(nrm[used]); g["uv"].append(places(lay, p["v"][used], given)); g["j"].append(ids[used]); g["w"].append(ww[used])
            g["f"].append(ix.reshape(-1, 3) + g["base"])
            g["m"].append(p["morph"][:, used] if p["morph"] is not None else None)
            g["base"] += len(used)
    # Nodes.
    nodes = [dict(name="Root", children=[1])]
    index = {n: i + 1 for i, n in enumerate(order)}
    for n in order:
        up = PARENT[n]
        nodes.append(dict(name="J_" + n, translation=[float(x) for x in TPOSE[n] - (TPOSE[up] if up else 0)]))
    for n in order:
        if PARENT[n]:
            nodes[index[PARENT[n]]].setdefault("children", []).append(index[n])
    blobs, views, accs = [], [], []

    def add(a, kind, comp, target=None, bounds=False):
        raw = a.tobytes()
        views.append(dict(buffer=0, byteOffset=sum(map(len, blobs)), byteLength=len(raw), **({"target": target} if target else {})))
        blobs.append(raw + b"\0" * (-len(raw) % 4))
        d = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=kind)
        if bounds:
            d["min"], d["max"] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        accs.append(d)
        return len(accs) - 1

    mats = dict(cloth="Drawn_CLOTH", cut="Drawn_Cut_CLOTH", skin="Drawn_Skin_SKIN", plain="Drawn_Plain_CLOTH", face="Drawn_Face_SKIN", eye="Drawn_Eye_FACE", lash="Drawn_Lash_FACE")
    keys = list(mats)

    def prim(k):
        g = groups[k]
        c = lambda n, ty: np.concatenate(g[n]).astype(ty)
        d = dict(attributes=dict(POSITION=add(c("v", np.float32), "VEC3", 5126, 34962, True), NORMAL=add(c("n", np.float32), "VEC3", 5126, 34962), TEXCOORD_0=add(c("uv", np.float32), "VEC2", 5126, 34962), JOINTS_0=add(c("j", np.uint16), "VEC4", 5123, 34962), WEIGHTS_0=add(c("w", np.float32), "VEC4", 5126, 34962)), indices=add(c("f", np.uint32).reshape(-1, 1), "SCALAR", 5125, 34963), material=keys.index(k))
        if g["m"][0] is not None:
            m = np.concatenate(g["m"], 1).astype(np.float32)
            d["targets"] = [dict(POSITION=add(q, "VEC3", 5126, 34962, True)) for q in m]
        print(k, g["base"], "points", sum(map(len, g["f"])), "triangles")
        return d

    meshes = [dict(name="Face", primitives=[prim(k) for k in ("face", "eye", "lash")]), dict(name="Body", primitives=[prim(k) for k in ("cloth", "cut", "skin", "plain")])]
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(order), 1, 1))
    for i, n in enumerate(order):
        ibm[i, 3, :3] = -TPOSE[n]
    skin = dict(inverseBindMatrices=add(ibm.reshape(-1, 16), "MAT4", 5126), joints=[index[n] for n in order], skeleton=1)
    nodes += [dict(name="Face", mesh=0, skin=0), dict(name="Body", mesh=1, skin=0), dict(name="secondary")]
    buf = io.BytesIO()
    # The game's light deepens the darks: they are painted lighter by as much.
    c = sheet[..., :3] / 255.0
    sheet[..., :3] = (np.clip(c ** (0.8 + 0.2 * c), 0, 1) * 255).astype(np.uint8)
    Image.fromarray(sheet, "RGBA").save(buf, "PNG", compress_level=3)
    raw = buf.getvalue()
    views.append(dict(buffer=0, byteOffset=sum(map(len, blobs)), byteLength=len(raw)))
    blobs.append(raw + b"\0" * (-len(raw) % 4))
    V = J["extensions"]["VRM"]
    find = lambda i: index[J["nodes"][i]["name"][2:]]
    props = []
    for k in keys:
        q = json.loads(json.dumps(V["materialProperties"][0]))
        cut = k in ("cut", "lash")
        q["name"] = mats[k]
        q["floatProperties"] |= {"_BlendMode": 2 if k == "lash" else 1 if cut else 0, "_SrcBlend": 5 if k == "lash" else 1, "_DstBlend": 10 if k == "lash" else 0, "_ZWrite": 0 if k == "lash" else 1, "_Cutoff": 0.5, "_OutlineWidthMode": 1 if k in ("cloth", "face", "skin") else 0, "_OutlineWidth": 0.12, "_CullMode": 2}
        q["vectorProperties"] = {"_Color": [1, 1, 1, 1], "_ShadeColor": {"cloth": [0.88, 0.88, 0.96, 1], "cut": [0.88, 0.88, 0.96, 1], "plain": [0.88, 0.88, 0.96, 1], "face": [0.95, 0.8, 0.79, 1], "skin": [0.95, 0.8, 0.79, 1]}.get(k, [1, 1, 1, 1]), "_MainTex": [0, 0, 1, 1], "_ShadeTexture": [0, 0, 1, 1], "_EmissionColor": [0, 0, 0, 0], "_OutlineColor": [0.06, 0.05, 0.09, 1]}
        q["textureProperties"] = {"_MainTex": 0, "_ShadeTexture": 0}
        q["keywordMap"] = {"_ALPHABLEND_ON": True} if k == "lash" else {"_ALPHATEST_ON": True} if cut else {}
        q["tagMap"] = {"RenderType": "Transparent" if k == "lash" else "TransparentCutout" if cut else "Opaque"}
        q["renderQueue"] = 3000 if k == "lash" else 2450 if cut else 2000
        props.append(q)
    shapes = json.loads(json.dumps(V["blendShapeMaster"]))
    for g in shapes["blendShapeGroups"]:
        g["materialValues"] = []
        g["binds"] = [dict(b, mesh=0) for b in g["binds"]]
    balls = lambda n, pts, r: dict(node=index[n], colliders=[dict(offset=dict(x=float(p[0]), y=float(p[1]), z=float(-p[2])), radius=r) for p in pts])
    down = lambda a, b, k: [(TPOSE[b] - TPOSE[a]) * t for t in np.linspace(0, 1, k)]
    colliders = [balls("Bip_C_UpperChest", [P(0, 0.03, 0.01), P(0, -0.06, 0.0)], 0.11), balls("Bip_C_Hips", [P(-0.05, -0.02, 0.0), P(0.05, -0.02, 0.0)], 0.12)]
    for s in "LR":
        colliders += [balls(f"Bip_{s}_UpperLeg", down(f"Bip_{s}_UpperLeg", f"Bip_{s}_LowerLeg", 5), 0.078), balls(f"Bip_{s}_LowerLeg", down(f"Bip_{s}_LowerLeg", f"Bip_{s}_Foot", 5), 0.058)]
    roots = lambda pre: [index[n] for n in order if n.startswith("Sec_" + pre) and not PARENT[n].startswith("Sec_")]
    spring = lambda name, st, gr, dr, r, on: dict(comment=name, stiffiness=st, gravityPower=gr, gravityDir=dict(x=0, y=-1, z=0), dragForce=dr, center=-1, hitRadius=r, bones=roots(name), colliderGroups=on)
    vrm = dict(exporterVersion="aurelith drawn.py", specVersion="0.0", meta=dict(V["meta"], title="Drawn test", texture=-1),
        humanoid=dict(V["humanoid"], humanBones=[dict(b, node=find(b["node"])) for b in V["humanoid"]["humanBones"] if J["nodes"][b["node"]]["name"][2:] in index]),
        firstPerson=dict(V["firstPerson"], firstPersonBone=index["Bip_C_Head"], meshAnnotations=[]), blendShapeMaster=shapes, materialProperties=props,
        secondaryAnimation=dict(boneGroups=[spring("LongHair", 1.0, 0.04, 0.35, 0.02, [0]), spring("FrontHair", 1.1, 0.03, 0.35, 0.012, [0]), spring("Coat", 1.6, 0.03, 0.35, 0.012, [1, 2, 3, 4, 5])], colliderGroups=colliders))
    doc = dict(asset=dict(version="2.0", generator="aurelith drawn.py"), extensionsUsed=["KHR_materials_unlit", "VRM"], scene=0, scenes=[dict(nodes=[0, len(nodes) - 3, len(nodes) - 2, len(nodes) - 1])], nodes=nodes, meshes=meshes, skins=[skin],
        materials=[dict(name=mats[k], pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=0.9), extensions=dict(KHR_materials_unlit={}), **({"alphaMode": "BLEND"} if k == "lash" else {"alphaMode": "MASK", "alphaCutoff": 0.5} if k == "cut" else {})) for k in keys],
        textures=[dict(source=0, sampler=0)], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], images=[dict(name="sheet", mimeType="image/png", bufferView=len(views) - 1)],
        accessors=accs, bufferViews=views, buffers=[dict(byteLength=sum(map(len, blobs)))], extensions=dict(VRM=vrm))
    js = json.dumps(doc).encode()
    js += b" " * (-len(js) % 4)
    data = b"".join(blobs)
    with open(OUT, "wb") as o:
        o.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(data)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(data), 0x004E4942) + data)
    print("joints", len(order), "file", (len(js) + len(data)) // 1024, "KB")


def painted():
    """The cleaned drawings, kept between runs until the code that cleans them changes."""
    here = open(__file__, "rb").read()
    key = hashlib.sha1(here[: here.index(b"# ---------------------------------------------------------------- 2 the shapes")] + DIR.encode()).hexdigest()[:16]
    kept = f"{OUT}.{key}.npz"
    if os.path.exists(kept):
        z = np.load(kept)
        for n, m in json.loads(str(z["meta"])).items():
            LAYERS[n] = dict(m, box=tuple(m["box"]), img=z[n].astype(float))
        return
    make_layers()
    for old in glob.glob(f"{OUT}.*.npz"):
        os.remove(old)
    np.savez(kept, meta=json.dumps({n: {k: ([int(q) for q in x] if k == "box" else x) for k, x in l.items() if k != "img"} for n, l in LAYERS.items()}), **{n: np.clip(l["img"], 0, 255).astype(np.uint8) for n, l in LAYERS.items()})


if __name__ == "__main__":
    painted()
    bv, bw = body()
    hair(bv, bw)
    coat(bv, bw)
    gear(bv, bw)
    face()
    write()
