#!/usr/bin/env python3
"""Draws the plan of the bigger world (#136) from docs/world-plan/plan.json. python3 scripts/world-plan.py out.jpg"""
import json, math, random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
P = json.loads((ROOT / 'docs/world-plan/plan.json').read_text())
HALF, S = P['half'], 2600           # 1 px per metre
F = '/usr/share/fonts/google-noto-vf/NotoSerif[wght].ttf'
rng = np.random.default_rng(7); random.seed(7)
def font(size, w=600):
    f = ImageFont.truetype(F, size); f.set_variation_by_axes([w]); return f
def px(x, z): return ((x + HALF) * S / (2 * HALF), (z + HALF) * S / (2 * HALF))
def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def noise(cell, oct=4):
    out = np.zeros((S, S), np.float32); a = 1; tot = 0
    for _ in range(oct):
        n = max(3, int(S / cell) + 3)
        g = Image.fromarray(rng.random((n, n), np.float32), 'F').resize((S, S), Image.BICUBIC)
        out += np.asarray(g) * a; tot += a; a *= .5; cell /= 2
    return np.clip(out / tot, 0, 1) * 2 - 1
def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def blur(a, r): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
def curve(pts, n=24):
    p = [np.array(q, float) for q in pts]; p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]; out = []
    for i in range(1, len(p) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = p[i - 1:i + 3]
            out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out + [tuple(p[-2])]

zz, xx = np.mgrid[0:S, 0:S].astype(np.float32) * (2 * HALF / S) - HALF
n1, n2, fine = noise(260), noise(260), noise(40, 3)
wx, wz = xx + n1 * 70, zz + n2 * 70

# land and sea
cz = np.interp(np.arange(S) * 2 * HALF / S - HALF, *zip(*[(a, b) for a, b in curve(P['coast'])]))
land = cz[None, :] - zz + noise(120, 4) * 34      # metres inland, roughly
for i in P['islands']: land = np.maximum(land, i['r'] - np.hypot(xx - i['x'], zz - i['z']) + n1 * 45 + fine * 9)

# colour by nearest land
w = []
for l in P['lands']:
    d = np.sqrt(((wx - l['x']) / l['rx']) ** 2 + ((wz - l['z']) / l['rz']) ** 2); w.append(np.exp(-np.clip(d, 0, 6) ** 2 * 2.6))
base = np.full((S, S), .045, np.float32); tot = base + sum(w)
col = base[..., None] * np.array(rgb('#86bd5a'), np.float32)
for l, k in zip(P['lands'], w): col = col + k[..., None] * np.array(rgb(l['color']), np.float32)
col /= tot[..., None]
W = {l['id']: k / tot for l, k in zip(P['lands'], w)}

# heights: mountain rim north, east and west, peaks, hills
rim = np.maximum.reduce([smooth(-960, -1290, zz + n1 * 90), smooth(1010, 1290, xx + n2 * 90) * smooth(640, 250, zz), smooth(-1060, -1290, xx + n1 * 90) * smooth(400, 0, zz)])
ridge = 1 - np.abs(noise(230, 5)) * 2.4
H = 26 * n1 + 9 * fine + rim * (190 + 170 * ridge) + W['peaks'] * (50 + 80 * ridge) + W['steppe'] * 40 + W['flowers'] * 26 * noise(150, 2)
H *= smooth(0, 200, land) * .9 + .1
snow = np.clip(smooth(150, 230, H) + W['steppe'] ** .7 * smooth(.25, .6, W['steppe']), 0, 1)[..., None]
rock = (smooth(90, 160, H))[..., None]
col = col * (1 - rock * .75) + np.array(rgb('#8f8aa6')) * rock * .75
col = col * (1 - snow) + np.array(rgb('#f1f6ff')) * snow
col *= (1 + fine * .07)[..., None]
sand = (smooth(75, 45, land) * smooth(-1050, -950, xx) * smooth(1000, 860, xx))[..., None]
col = col * (1 - sand) + np.array(rgb('#f7e3ae')) * sand
gz, gx = np.gradient(H, 2 * HALF / S)
shade = np.clip((-gx * .75 - gz * .75) * -1, -1, 1)
col = np.where(shade[..., None] > 0, col + (np.array([255, 248, 214]) - col) * shade[..., None] * .5, col + (np.array([52, 58, 120]) - col) * -shade[..., None] * .62)
# sea
deep = smooth(0, -330, land)[..., None]; shal = smooth(0, -70, land)[..., None]
sea = np.array(rgb('#8ff0e0')) * (1 - shal) + np.array(rgb('#35b9d8')) * shal
sea = sea * (1 - deep) + np.array(rgb('#1f6fb8')) * deep
sea *= (1 + fine * .03)[..., None]
foam = (np.exp(-((land + 9) / 5) ** 2) * .9 + np.exp(-((land + 30) / 4) ** 2) * .45 * (n2 > -.1))[..., None]
sea = sea * (1 - np.clip(foam, 0, 1)) + 255 * np.clip(foam, 0, 1)
m = smooth(-2, 2, land)[..., None]; col = sea * (1 - m) + col * m

# rivers and lakes
def mask(draw):
    im = Image.new('L', (S, S)); draw(ImageDraw.Draw(im)); return im
def river(d, grow=0):
    for r in P['rivers']:
        pts = curve(r['pts'], 90)
        for i, (x, z) in enumerate(pts):
            q = r['w'] * (.45 + .75 * i / len(pts)) / 1.6 + grow; X, Y = px(x, z); d.ellipse([X - q, Y - q, X + q, Y + q], 255)
def lake(d, ice, grow=0):
    for l in P['lakes']:
        if bool(l.get('ice')) != ice: continue
        pts = []
        for k in range(90):
            a = k / 90 * math.tau; q = 1 + .09 * math.sin(3 * a + l['x']) + .05 * math.sin(5 * a)
            pts.append(px(l['x'] + math.cos(a) * (l['rx'] * q + grow), l['z'] + math.sin(a) * (l['rz'] * q + grow)))
        d.polygon(pts, 255)
arr = lambda im, r=1: (np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255)[..., None]
bank = arr(mask(lambda d: (river(d, 5), lake(d, False, 8), lake(d, True, 8))), 3) * m
col = col * (1 - bank * .55) + np.array(rgb('#fff6d8')) * bank * .55
wat = arr(mask(lambda d: (river(d), lake(d, False)))) * m
col = col * (1 - wat) + np.array(rgb('#4fc3e0')) * wat
ice = arr(mask(lambda d: lake(d, True))); col = col * (1 - ice) + np.array(rgb('#4a86c9')) * ice
img = Image.fromarray(np.clip(col, 0, 255).astype('uint8')).convert('RGBA')

# roads
road = Image.new('L', (S * 1, S)); d = ImageDraw.Draw(road); cas = Image.new('L', (S, S)); dc = ImageDraw.Draw(cas)
near = Image.new('L', (S, S)); dn = ImageDraw.Draw(near)
lens = []
for r in P['roads']:
    pts = [px(*q) for q in curve(r['pts'])]; wd = 5 if r.get('minor') else 9
    dc.line(pts, 255, wd + 7, 'curve'); d.line(pts, 255, wd, 'curve'); dn.line(pts, 255, 44)
    lens.append(sum(math.dist(a, b) for a, b in zip(pts, pts[1:])) * 2 * HALF / S)
img.paste(rgb('#8a6440'), mask=cas.filter(ImageFilter.GaussianBlur(1)).point(lambda v: int(v * .7)))
img.paste(rgb('#ffeec2'), mask=road.filter(ImageFilter.GaussianBlur(.8)))

# small things that grow, drawn at 3x then shrunk
def sprite(kind, c):
    k = 6; im = Image.new('RGBA', (40 * k, 48 * k)); d = ImageDraw.Draw(im)
    dark = tuple(int(v * .62 + a) for v, a in zip(c, (0, 0, 26))); lite = tuple(min(255, int(v * 1.12 + 22)) for v in c)
    E = lambda x, y, r, f, sq=1: d.ellipse([(x - r) * k, (y - r * sq) * k, (x + r) * k, (y + r * sq) * k], f)
    d.ellipse([7 * k, 40 * k, 35 * k, 47 * k], (20, 30, 70, 70))
    if kind == 'round':
        d.rectangle([18.5 * k, 32 * k, 21.5 * k, 43 * k], (92, 62, 58, 255))
        for x, y, r in ((20, 22, 13), (12, 27, 8), (28, 27, 8)): E(x, y, r, dark)
        for x, y, r in ((18, 19, 10), (11, 25, 5.5), (25, 24, 6)): E(x, y, r, c)
        E(15, 15, 5, lite)
    elif kind == 'pine':
        for i, (y, h, q) in enumerate(((44, 18, 13), (34, 17, 10), (24, 18, 7))):
            d.polygon([((20 - q) * k, y * k), ((20 + q) * k, y * k), (20 * k, (y - h) * k)], dark); d.polygon([((20 - q) * k, y * k), ((20 + q * .1) * k, y * k), (20 * k, (y - h) * k)], c if i < 2 else lite)
    elif kind == 'cap':
        d.rounded_rectangle([17 * k, 22 * k, 23 * k, 44 * k], 3 * k, (196, 232, 255, 255)); d.pieslice([4 * k, 6 * k, 36 * k, 40 * k], 180, 360, dark); d.pieslice([4 * k, 6 * k, 32 * k, 36 * k], 180, 345, c)
        for x, y, r in ((13, 16, 2.6), (22, 12, 2), (27, 19, 2.4)): E(x, y, r, (235, 255, 250, 255))
    elif kind == 'bamboo':
        for x in (11, 17, 23, 29): d.line([x * k, 44 * k, (x + 2) * k, 8 * k], c, int(2.2 * k)); d.polygon([(x * k, 12 * k), ((x + 9) * k, 6 * k), ((x + 3) * k, 17 * k)], lite); d.polygon([(x * k, 24 * k), ((x - 7) * k, 20 * k), (x * k, 29 * k)], dark)
    elif kind == 'palm':
        d.line([(18 * k, 44 * k), (19 * k, 30 * k), (22 * k, 17 * k)], (150, 108, 74, 255), int(2.8 * k), 'curve')
        for a in (-.2, .7, 2.2, 3.1, 3.9, 5.4): d.polygon([(22 * k, 17 * k), ((22 + 9 * math.cos(a) + 2) * k, (12 + 7 * math.sin(a)) * k), ((22 + 17 * math.cos(a)) * k, (20 + 9 * math.sin(a)) * k)], c if a < 3 else lite)
    elif kind == 'crystal':
        for x, h, q in ((13, 22, 5), (27, 18, 5), (20, 34, 6)): d.polygon([((x - q) * k, 44 * k), ((x - q) * k, (50 - h) * k), (x * k, (43 - h) * k), (x * k, 44 * k)], lite); d.polygon([(x * k, 44 * k), (x * k, (43 - h) * k), ((x + q) * k, (50 - h) * k), ((x + q) * k, 44 * k)], dark)
    elif kind == 'spire':
        d.polygon([(8 * k, 45 * k), (11 * k, 14 * k), (17 * k, 6 * k), (27 * k, 8 * k), (31 * k, 20 * k), (34 * k, 45 * k)], dark); d.polygon([(8 * k, 45 * k), (11 * k, 14 * k), (17 * k, 6 * k), (20 * k, 9 * k), (19 * k, 45 * k)], c); d.ellipse([10 * k, 4 * k, 30 * k, 13 * k], (226, 134, 60, 255))
    elif kind == 'flower':
        for q in range(26): E(random.uniform(5, 35), random.uniform(30, 45), 1.7, random.choice([c, lite, (255, 236, 130), (255, 170, 210)]))
    return im
cache = {}
def stamp(kind, c, x, z, size):
    key = (kind, c, int(size / 3)); 
    if key not in cache: cache[key] = sprite(kind, c).resize((int(size), int(size * 1.2)), Image.LANCZOS)
    s = cache[key]; X, Y = px(x, z); img.alpha_composite(s, (max(0, min(S - s.width, int(X - s.width / 2)))
        , max(0, min(S - s.height, int(Y - s.height * .92)))))
KINDS = {
    'halo': (.42, [('round', '#4fae4a'), ('round', '#67bf4b'), ('round', '#f09ac0')], 38), 'glasswater': (.8, [('round', '#f7a3c8'), ('round', '#f58bb8'), ('round', '#ffc0d9')], 40),
    'peaks': (.62, [('spire', '#c2a37c'), ('spire', '#b3977e'), ('round', '#e08038')], 58), 'steppe': (.62, [('pine', '#9dbbe0'), ('pine', '#7fa3d4'), ('crystal', '#7fd6f5')], 44),
    'whisper': (.98, [('round', '#17707a'), ('cap', '#2f6fe0'), ('round', '#1d8278'), ('cap', '#9a63e0'), ('cap', '#22b39a')], 46), 'ember': (.75, [('round', '#e2622b'), ('round', '#f0922f'), ('round', '#cc4128')], 40),
    'coast': (.32, [('palm', '#3fae5a'), ('round', '#5cb84c')], 44), 'springs': (.98, [('bamboo', '#5fae4f'), ('bamboo', '#7cc25a')], 42), 'flowers': (.98, [('flower', '#8c63d8'), ('flower', '#b37be8'), ('flower', '#f4c431')], 52)}
ids = [l['id'] for l in P['lands']]; stack = np.stack([W[i] for i in ids]); best = stack.argmax(0); top = stack.max(0)
near = np.asarray(near); wets = np.asarray(mask(lambda d: (river(d, 16), lake(d, False, 20), lake(d, True, 20))))
labels = [(l['label'], 25 * len(l['name'])) for l in P['lands']]
spots = []
step = 37
for gzv in range(-HALF + 20, HALF, step):
    for gxv in range(-HALF + 20, HALF, step):
        x, z = gxv + random.uniform(-15, 15), gzv + random.uniform(-15, 15); X, Y = (int(min(S - 1, max(0, v))) for v in px(x, z))
        if land[Y, X] < 26 or near[Y, X] or wets[Y, X]: continue
        if any(math.hypot(x - s['x'], (z - s['z'] + 25)) < 92 for s in P['sights']): continue
        if any(abs(x - l[0]) < hw * .56 + 20 and -30 < z - l[1] < 72 for l, hw in labels): continue
        i = ids[best[Y, X]]; t = top[Y, X]
        if land[Y, X] < 75 : spots.append((z, 'palm', '#46b35c', x, 44)) if random.random() < .3 and -950 < x < 900 else None; continue
        if rim[Y, X] > .45: continue
        p, ks, size = KINDS[i]
        if random.random() > p * float(smooth(.2, .7, t)) + .1: continue
        k, c = random.choice(ks) if t > .4 else ('round', '#5aa84c'); spots.append((z, k, c, x, size * random.uniform(.8, 1.15)))
for z, k, c, x, size in sorted(spots, key=lambda s: s[0]): stamp(k, rgb(c), x, z, size)

# drifting cloud over the peaks
cl = noise(170, 5); sea_c = smooth(.0, .35, cl + W['peaks'] * .95 - .52) * smooth(-300, -520, zz + n1 * 60)
sea_c = np.maximum(sea_c * .8, smooth(.1, .5, cl + rim * .55 - .3) * .5 * rim)
veil = Image.fromarray((blur(sea_c, 5) * 225).astype('uint8')); sh = Image.new('L', (S, S)); sh.paste(veil, (14, 20))
img.paste((70, 70, 130), mask=sh.point(lambda v: int(v * .3))); img.paste((255, 247, 240), mask=veil)

# landmark icons
def icon(kind, x, z):
    k = 4; n = 150; im = Image.new('RGBA', (n * k, n * k)); d = ImageDraw.Draw(im); L = lambda *p: [(a * k, b * k) for a, b in p]
    poly = lambda c, *p: d.polygon(L(*p), c); R = lambda a, b, c_, e, c: d.rectangle([a * k, b * k, c_ * k, e * k], c); E = lambda x, y, r, c, sq=1: d.ellipse([(x - r) * k, (y - r * sq) * k, (x + r) * k, (y + r * sq) * k], c)
    if kind != 'pier': d.ellipse([22 * k, 122 * k, 128 * k, 146 * k], (20, 26, 70, 70))
    if kind == 'tree':
        poly('#6b4638', (62, 134), (68, 80), (82, 80), (90, 134), (100, 140), (52, 140))
        for x_, y, r in ((75, 52, 40), (42, 68, 24), (108, 68, 24)): E(x_, y, r, '#c9741c')
        for x_, y, r in ((70, 44, 33), (40, 62, 18), (102, 60, 19)): E(x_, y, r, '#f2a52c')
        for x_, y, r in ((60, 32, 17), (36, 56, 8), (96, 52, 8)): E(x_, y, r, '#ffd257')
        for x_, y in ((45, 84), (60, 92), (95, 90), (110, 82)): E(x_, y, 4, '#fff6c8')
    elif kind == 'torii':
        for a in (42, 98): R(a, 48, a + 10, 138, '#d8342a')
        R(32, 58, 118, 67, '#e8453a'); poly('#2b2a44', (18, 28), (132, 28), (124, 42), (26, 42)); R(28, 42, 122, 48, '#e8453a'); R(70, 48, 80, 58, '#f3c04b')
    elif kind == 'arch':
        d.arc([28 * k, 26 * k, 122 * k, 130 * k], 180, 262, '#efe2c4', 17 * k); d.arc([28 * k, 26 * k, 122 * k, 130 * k], 288, 360, '#d2c19f', 17 * k); R(28, 78, 45, 138, '#efe2c4'); R(105, 78, 122, 138, '#d2c19f'); E(75, 84, 17, '#fff3b0')
    elif kind == 'ring':
        E(75, 78, 56, '#51649c'); E(75, 78, 47, '#0e4fa0'); E(75, 78, 40, '#1fb6d8')
        for q in range(4): d.arc([(45 + q * 6) * k, (48 + q * 6) * k, (105 - q * 6) * k, (108 - q * 6) * k], q * 80, q * 80 + 220, '#d8fff8', 4 * k)
        R(40, 128, 110, 140, '#8fa6d8')
    elif kind == 'village':
        for a, b, s_, c in ((14, 82, 1, '#b5372c'), (94, 86, 1, '#8c2c3a'), (52, 70, 1.35, '#c9472f')):
            q = 42 * s_; R(a + 4, b, a + q - 4, b + 42 * s_ * .95, '#fff0d4'); poly(c, (a - 4, b + 4), (a + q / 2, b - 30 * s_), (a + q + 4, b + 4)); R(a + q / 2 - 6, b + 12, a + q / 2 + 6, b + 27, '#ffd24a')
    elif kind == 'mushroom':
        poly('#cfeeff', (62, 140), (67, 66), (85, 66), (92, 140)); d.pieslice([8 * k, 12 * k, 142 * k, 138 * k], 180, 360, '#1b3fb0'); d.pieslice([8 * k, 12 * k, 128 * k, 124 * k], 180, 348, '#3f7bf0'); d.ellipse([10 * k, 64 * k, 140 * k, 88 * k], '#7ff5e2')
        for x_, y, r in ((42, 44, 8), (75, 28, 7), (104, 46, 9)): E(x_, y, r, '#e8fffb')
    elif kind == 'pagoda':
        for i, q in enumerate((46, 38, 30)): y = 112 - i * 34; R(75 - q * .62, y, 75 + q * .62, y + 26, '#d8402f'); R(75 - 8, y + 6, 75 + 8, y + 22, '#ffd866'); poly('#2a6a66', (75 - q - 6, y + 4), (75 - q * .5, y - 12), (75 + q * .5, y - 12), (75 + q + 6, y + 4))
        R(73, 14, 77, 34, '#f3c04b')
    elif kind == 'lighthouse':
        poly('#fff7ea', (56, 138), (63, 48), (87, 48), (94, 138)); poly('#e4513d', (58, 112), (60.5, 86), (89.5, 86), (92, 112)); R(62, 32, 88, 48, '#ffe27a'); poly('#e4513d', (56, 33), (75, 12), (94, 33)); poly((255, 240, 160, 110), (88, 40), (150, 20), (150, 66)); poly((255, 240, 160, 110), (62, 40), (0, 20), (0, 66))
    elif kind == 'pier':
        R(68, 10, 84, 128, '#a5754a'); 
        for y in range(14, 128, 12): R(64, y, 88, y + 5, '#c99a66')
        poly('#fff8ea', (100, 92), (134, 92), (126, 106), (106, 106)); poly('#ff8b6b', (116, 88), (116, 50), (138, 86))
    elif kind == 'spring':
        E(75, 112, 48, '#b9ac9c', .5); E(75, 110, 38, '#74dfe0', .46)
        for a in (54, 75, 96): d.line(L(*[(a + 6 * math.sin(t / 5), 100 - t * 1.5) for t in range(0, 44)]), (255, 255, 255, 220), 5 * k)
    elif kind == 'windmill':
        poly('#fff0d4', (54, 138), (62, 66), (88, 66), (96, 138)); poly('#7a4bb0', (56, 68), (75, 42), (94, 68))
        for a in (.4, 1.97, 3.54, 5.11): c_, s_ = math.cos(a), math.sin(a); poly('#ffffff', (75, 64), (75 + 56 * c_ - 9 * s_, 64 + 56 * s_ + 9 * c_), (75 + 56 * c_ + 5 * s_, 64 + 56 * s_ - 5 * c_))
        E(75, 64, 5, '#5c4038')
    im = im.resize((n, n), Image.LANCZOS); a = im.getchannel('A'); g = a.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1)); X, Y = px(x, z); o = (int(X - n / 2), int(Y - n * .88 + (75 if kind == 'pier' else 0)))
    if kind != 'pier': im2 = Image.new('RGBA', (n, n)); im2.paste((255, 255, 255, 255), mask=g.point(lambda v: 0 if v < 90 else v)); img.alpha_composite(im2, o)
    img.alpha_composite(im, o)
for s in sorted(P['sights'], key=lambda s: s['z']): icon(s['icon'], s['x'], s['z'])

d = ImageDraw.Draw(img)
def text(x, z, t, size, fill='#ffffff', w=700, edge='#22304f', ew=None):
    d.text(px(x, z), t, fill, font(size, w), 'mm', stroke_width=ew or max(3, size // 9), stroke_fill=edge)
# viewpoints
for x, z in P['views']:
    X, Y = px(x, z); d.ellipse([X - 21, Y - 21, X + 21, Y + 21], '#fff', '#22304f', 4); d.ellipse([X - 14, Y - 8, X + 14, Y + 8], '#22304f'); d.ellipse([X - 5, Y - 5, X + 5, Y + 5], '#fff')
# running times on the roads (jog 5.2 m/s)
def mins(s): return f'{int(round(s / 15) * 15) // 60}:{int(round(s / 15) * 15) % 60:02d}'
for r, L_ in zip(P['roads'], lens):
    if r.get('minor'): continue
    c = curve(r['pts']); x, z = c[int(len(c) * r.get('at', .55))]; X, Y = px(x, z); t = mins(L_ / 5.2)
    d.rounded_rectangle([X - 46, Y - 24, X + 46, Y + 24], 24, '#fff4d2', '#8a6440', 4); d.text((X, Y - 1), t, '#5a3b22', font(32, 700), 'mm'); print(r['a'], '-', r['b'], round(L_), 'm', t)
TAG = {'new': ('NEW', '#ff7a59'), 'idea': ('MY IDEA', '#8b5cf6')}
for l in P['lands']:
    x, z = l['label']; text(x, z, l['name'], 58, w=800)
    if l['status'] in TAG:
        t, c = TAG[l['status']]; X, Y = px(x, z + 54); q = font(28, 800).getlength(t) / 2 + 16; d.rounded_rectangle([X - q, Y - 21, X + q, Y + 21], 21, c, '#fff', 3); d.text((X, Y - 1), t, '#fff', font(28, 800), 'mm')
# scale, north
X, Y = 90, S - 90; d.line([X, Y, X + 500, Y], '#fff', 8); [d.line([X + q, Y - 14, X + q, Y + 14], '#fff', 8) for q in (0, 500)]; d.text((X + 250, Y - 34), '500 m', '#fff', font(38, 700), 'mm', stroke_width=4, stroke_fill='#22304f')
d.polygon([(S - 110, 60), (S - 140, 150), (S - 110, 128), (S - 80, 150)], '#fff', '#22304f'); d.text((S - 110, 178), 'N', '#fff', font(48, 800), 'mm', stroke_width=5, stroke_fill='#22304f')
# today's world, to compare
a, b = px(-262, -262), px(262, 262)
for i in range(0, 524, 26):
    for q in ((a[0] + i, a[1], a[0] + i + 14, a[1]), (a[0] + i, b[1], a[0] + i + 14, b[1]), (a[0], a[1] + i, a[0], a[1] + i + 14), (b[0], a[1] + i, b[0], a[1] + i + 14)): d.line(q, '#ffffff', 5)
d.text((b[0] - 8, a[1] + 28), "today's whole world", '#fff', font(30, 700), 'rm', stroke_width=4, stroke_fill='#22304f')
# a walk across the heights, below the map
B = 640; f = P['profile']; g = np.linspace(0, 1, B)[:, None, None]
sky = np.broadcast_to(np.array(rgb('#4f9be8')) * (1 - g) + np.array(rgb('#e4f4ff')) * g, (B, S, 3)).copy()
Yh = lambda h: B - 120 - h * 1.12
lx, lh = zip(*curve(f['line'])); hs = np.interp(np.arange(S), lx, lh) + 5 * n1[900] * (np.interp(np.arange(S), lx, lh) > 6); yy = np.arange(B)[:, None]; top_y = Yh(hs)[None, :]
sky = np.where((yy > Yh(0))[..., None], np.array(rgb('#2c8fce'), float), sky)
g_ = np.array([rgb('#a48f86'), rgb('#79c05a'), rgb('#f4dfaa')], float); kk = np.stack([smooth(90, 150, hs), 1 - smooth(90, 150, hs) - (1 - smooth(8, 16, hs)), 1 - smooth(8, 16, hs)], 1) @ g_
depth = np.clip((yy - top_y) / 200, 0, 1)[..., None]; sky = np.where((yy > top_y)[..., None], kk[None] * (1 - depth * .45), sky)
strip = Image.fromarray(np.clip(sky, 0, 255).astype('uint8')); ds = ImageDraw.Draw(strip); cm = Image.new('L', (S, B)); dc = ImageDraw.Draw(cm)
for i in range(150):
    x = random.uniform(-40, 1500); r = random.uniform(18, 46) * (1 - max(0, x - 700) / 1100); dc.ellipse([x - r * 1.7, Yh(f['clouds']) - r * .6, x + r * 1.7, Yh(f['clouds']) + r * .6], int(235 - max(0, x - 600) * .16))
strip.paste('#fff', mask=cm.filter(ImageFilter.GaussianBlur(5)))
for x, n_, h_ in f['marks']:
    y = max(70, Yh(np.interp(x, lx, lh)) - 105); x = max(x, 260); ds.text((x, y), n_, '#fff', font(46, 800), 'mm', stroke_width=5, stroke_fill='#22304f'); ds.text((x, y + 48), h_, '#fff4d2', font(36, 700), 'mm', stroke_width=4, stroke_fill='#22304f')
ds.text((760, Yh(f['clouds']) - 62), 'sea of clouds, fly above it', '#5a4a86', font(36, 700), 'mm')
ds.text((S - 40, 46), 'Side view, north-west to south (heights stretched)', '#fff', font(36, 700), 'rm', stroke_width=4, stroke_fill='#22304f')
full = Image.new('RGB', (S, S + B + 12), '#fff'); full.paste(img.convert('RGB'), (0, 0)); full.paste(strip, (0, S + 12)); img = full
out = sys.argv[1] if len(sys.argv) > 1 else str(ROOT / 'docs/world-plan/plan.jpg'); img.convert('RGB').save(out, quality=88)
