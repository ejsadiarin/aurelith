"""How far a model's face is from its drawing, line by line (pictures by scripts/sheet-look.ts <who> <name> face,face34,faceleft, in the drawing's stance):
python3 scripts/face-diff.py <folder of sheets> <name> → .shots/look/<name>-facediff.jpg (drawing red, model blue, the gap in green, % of the head's height; + the model stands out further) and the numbers.
Only where skin ends against the ground, the neck or its own ink in both pictures: under hair nothing is scored."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from sheet_layout import layout
D, N = sys.argv[1], sys.argv[2]
L = layout(D)
HEAD = L["head"]
W, H, HIGH, MID = 1155, 1100, 0.42, 1.54  # the pictures of sheet-look.ts: metres of a figure 1.72 m tall
PX = H / HIGH * 1.72 / L["px"]  # of a picture to one row of the figure's sheet
ROW0 = L["sole"][L["body"]] - MID / 1.72 * L["px"]  # the row at the picture's middle
Y = lambda r: H / 2 + (r - ROW0) * PX
FACE = L["face"]
CHIN = FACE["chin"]
DOWN = CHIN - 151.0  # the rows below are hers
TALL = (CHIN - FACE["crown"]) * FACE["small"] * PX  # crown to chin, px
ANGLE = sys.argv[3] if len(sys.argv) > 3 else "face34"
VIEWS = {"face": "front", ANGLE: "angle", "faceleft": "side"}


def pictures():
    sheet = Image.open(f"{D}/{L['files'][4]}").convert("RGB")
    k = PX / HEAD["scale"] * FACE["small"]
    for (v, name), cx in zip(VIEWS.items(), HEAD["at"]):
        cy = HEAD["y0"] + (ROW0 - HEAD["r0"]) * HEAD["scale"]
        box = (cx - W / 2 / k, cy - H / 2 / k, cx + W / 2 / k, cy + H / 2 / k)
        alone = Image.new("RGB", sheet.size, sheet.getpixel((4, 4)))  # without the heads beside it
        wide = HEAD.get("wide", 260)
        alone.paste(sheet.crop((max(cx - wide, 0), 0, cx + wide, sheet.height)), (max(cx - wide, 0), 0))
        yield v, name, alone.transform((W, H), Image.EXTENT, box, Image.BICUBIC), Image.open(f".shots/look/{N}-{v}.png").convert("RGB")


def parts(im):
    a = np.asarray(im).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    skin = (r > 205) & (r - g > 9) & (r - b > 8) & (g > 165)
    hair = (r > 200) & (r - g < 9) & (r - b > 8)
    ground = (b >= r) & (r > 170) & (np.abs(r - g) < 14)
    iris = (b - r > 45) & (g > 90)
    dark = a.max(-1) < 105
    return dict(skin=skin, hair=hair, ground=ground, iris=iris, dark=dark)


def edge(p, y, x, way, stop=14, over=False):
    """Out from `x` on row `y` to where the skin ends; None when hair lies over it (`over`: it lies behind, as the far lock does at an angle). Small marks (nose, mouth) are stepped over."""
    skin, last, off = p["skin"][y], x, 0
    while 0 < x < W - 1:
        x += way
        off = 0 if skin[x] else off + 1
        if skin[x]:
            last = x
        if off >= stop:
            break
        if off and off <= 5 and p["skin"][y, x] is False:
            continue
    beyond = slice(last + 1, last + 26) if way > 0 else slice(max(last - 25, 0), last)
    return None if not over and max(p["hair"][y, beyond].mean(), p["dark"][y, beyond].mean()) > 0.35 else last


def ink(im, y, x, way, reach):
    """The jaw's line against the neck: skin on both sides, so the darkest mark on the way out."""
    a = np.asarray(im.convert("L")).astype(float)[y]
    xs = np.arange(x, x + way * reach, way)
    xs = xs[(xs > 1) & (xs < W - 2)]
    v = a[xs]
    drop = np.median(v[:20]) - v
    hit = np.nonzero(drop > 24)[0]
    return int(xs[hit[0]]) if len(hit) else None


def landmarks(im, p, name):
    """Rows of the iris' middle and of the chin's lowest skin: what the views are registered by, for they were drawn a few rows apart."""
    e = eye(p, 1, name)
    grey = np.asarray(im.convert("L")).astype(float)
    top = int(Y(CHIN - 12))
    if name == "front":
        xs = [W // 2]
    else:  # the lowest point is searched from the chin's front inwards
        run = np.nonzero(np.convolve(p["skin"][top], np.ones(60), "same") > 52)[0]
        xs = range(int(run[0] + 2.5 * PX), int(run[0] + 13 * PX), 3) if len(run) else [W // 2]
    best = (np.nan, xs[0])
    for x in xs:
        col = grey[top : int(Y(CHIN + 3)), x - 3 : x + 4].mean(1)
        fall = np.nonzero(np.median(col[:15]) - col > 24)[0]
        if len(fall):  # the middle of the ink
            low = top + fall[0] + int(np.argmin(col[fall[0] : fall[0] + int(2 * PX)]))
            best = best if low <= best[0] else (low, x)
    return e["y"], best[0]


def eye(p, side, name):
    """Iris and lash of one eye: middles and sizes, rows and px."""
    y0, y1 = int(Y(84 + DOWN * 0.4)), int(Y(116 + DOWN * 0.4))
    m = p["iris"][y0:y1].copy()
    cut = W // 2 if name == "front" else None
    if name == "front":
        m[:, cut:] = m[:, cut:] if side > 0 else False
        m[:, :cut] = m[:, :cut] if side < 0 else False
    cols = np.nonzero(m.sum(0) > 6)[0]
    if not len(cols):
        return None
    groups = np.split(cols, np.nonzero(np.diff(cols) > 40)[0] + 1)
    groups = [g for g in groups if len(g) > 8]
    if name == "angle":
        groups = [groups[-1] if side > 0 else groups[0]]
    g = max(groups, key=len)
    sub = m[:, g[0] : g[-1] + 1]
    rows = np.nonzero(sub.sum(1) > 3)[0]
    x, y = (g[0] + g[-1]) / 2, y0 + (rows[0] + rows[-1]) / 2
    # The lash: dark marks joined round it.
    d = p["dark"][int(y - 60) : int(y + 14), int(x - 95) : int(x + 95)]
    c = np.nonzero(d.sum(0) > 2)[0]
    t = np.nonzero(d.sum(1) > 12)[0]
    lash = (x - 95 + c[0], x - 95 + c[-1], y - 60 + t[0]) if len(c) and len(t) else (np.nan,) * 3
    return dict(x=x, y=y, wide=len(g), high=len(rows), lash_in=lash[0], lash_out=lash[1], lash_top=lash[2])


font = ImageFont.load_default(26)
small = ImageFont.load_default(20)
sheet = Image.new("RGB", (W * 3, H * 2), "white")
total = {}
for i, (v, name, a, b) in enumerate(pictures()):
    P = [parts(a), parts(b)]
    (e0, c0), (e1, c1) = landmarks(a, P[0], name), landmarks(b, P[1], name)
    up = ((e0 - e1) + (c0 - c1)) / 2 if FACE["by"] == "both" else c0 - c1  # the drawing is laid over the model by eye and chin, or by the chin alone
    print(f"\n{name}: drawing's eye at row {ROW0 + (e0 - H / 2) / PX:.1f}, chin {ROW0 + (c0 - H / 2) / PX:.1f}; model's eye {ROW0 + (e1 - H / 2) / PX:.1f}, chin {ROW0 + (c1 - H / 2) / PX:.1f}; moved {-up / PX:+.1f} rows")
    a = a.transform((W, H), Image.AFFINE, (1, 0, 0, 0, 1, up), Image.BICUBIC)
    P[0] = parts(a)
    lines = []
    rows = np.arange(109 if name == "side" else 121 if name == "front" else 125, 150.5 if name != "angle" else 147, 1.5) + DOWN
    far = [eye(p, -1, name)["x"] if name == "angle" else 0 for p in P]
    start = dict(front=W // 2 + 12, angle=None, side=None)[name]
    for way in ((-1, 1) if name == "front" else (-1,)):
        tracks = [[], []]
        for r in rows:
            y = int(round(Y(r)))
            for t, p, im in ((0, P[0], a), (1, P[1], b)):
                if start is not None:
                    x = start
                elif name == "angle":  # the far cheek's line: down from under the far eye, each row from the one before
                    x = int(next((q for q in reversed(tracks[t]) if q is not None), far[t]) + (5 * PX if tracks[t] else 0))
                    tracks[t].append(ink(im, y, x, way, int(16 * PX)))
                    continue
                else:  # the first skin right of the ground or the far lock, well inside
                    run = np.nonzero(np.convolve(p["skin"][y], np.ones(60), "same") > 52)[0]
                    if not len(run):
                        tracks[t].append(None); continue
                    x = int(run[0]) + 20
                e = edge(p, y, x, way)
                if name == "front" and r > 124 + DOWN:
                    j = ink(im, y, x + way * 40 if r < 142 + DOWN else x, way, 330)
                    e = j if j is not None and (e is None or abs(j - W / 2) < abs(e - W / 2)) else e
                    if e is not None and p["hair"][y, min(e, e + way * 24) : max(e, e + way * 24)].mean() > 0.35:
                        e = None
                tracks[t].append(e)
        # A row whose gap leaps away from its neighbours' met another edge (neck, lock, mouth): not scored.
        gap = np.array([np.nan if None in q else q[1] - q[0] for q in zip(*tracks)], float) / TALL * 100
        for k in range(len(rows)):
            near = np.delete(gap[max(k - 4, 0) : k + 5], min(k, 4))
            if np.isfinite(gap[k]) and np.isfinite(near).any() and abs(gap[k] - np.nanmedian(near)) > 5:
                tracks[0][k] = tracks[1][k] = None
        lines.append((way, tracks))
    if name != "front":  # depth has no mark of its own on the sheet: the whole line is laid over the other, only its shape is scored
        t = lines[0][1]
        low, high = FACE.get("lay", (0, 999)) if name == "side" else (0, 999)
        gaps = [q - p for r, p, q in zip(rows, *t) if p is not None and q is not None and low <= r <= high]
        over = int(round(np.median(gaps)))
        print(f"  the drawing's face is moved {over / PX:+.1f} px of the sheet sideways")
        a = a.transform((W, H), Image.AFFINE, (1, 0, -over, 0, 1, 0), Image.BICUBIC)
        P[0] = parts(a)
        t[0] = [None if p is None else p + over for p in t[0]]
    if name == "side":
        nose = [min((x, r) for r, x in zip(rows, k) if x is not None and r < CHIN - 24) for k in lines[0][1]]
        print(f"  nose's tip: row {nose[0][1]:.1f} drawn, {nose[1][1]:.1f} the model's ({(nose[1][1] - nose[0][1]) * PX / TALL * 100:+.1f} %); out {(nose[0][0] - nose[1][0]) / TALL * 100:+.1f} %")
    both = Image.blend(a, b, 0.5)
    both = Image.blend(both, Image.new("RGB", both.size, "white"), 0.55)
    draw = ImageDraw.Draw(both)
    print(f"  (row, drawing, model: rows of her figure's sheet from the middle; gap % of the head)")
    for way, tracks in lines:
        for t, colour in ((0, (215, 30, 30)), (1, (30, 80, 220))):
            run = []
            for r, x in list(zip(rows, tracks[t])) + [(0, None)]:
                if x is None or (run and abs(run[-1][0] - x) > 45):
                    if len(run) > 1:
                        draw.line(run, fill=colour, width=4)
                    run = []
                if x is not None:
                    run.append((x, Y(r)))
        for k, r in enumerate(rows):
            p, q = tracks[0][k], tracks[1][k]
            if p is None or q is None:
                continue
            gap = (q - p) * way / TALL * 100
            total.setdefault(name + dict([(-1, " her right"), (1, " her left")])[way] if name == "front" else name, []).append((r, gap))
            if k % 2 == 0:
                draw.text(((min(p, q) - 74) if way < 0 else max(p, q) + 14, Y(r) - 11), f"{gap:+.1f}", fill=(0, 130, 40), font=small)
            print(f"  {'<' if way < 0 else '>'} {r:5.1f}  {(p - W / 2) / PX:7.1f} {(q - W / 2) / PX:7.1f}  {gap:+.1f}")
    for side in ((-1, 1) if name != "side" else (1,)):
        e = [eye(p, side, name) for p in P]
        if None in e:
            continue
        s, m = e
        print(f"  eye {'near/left' if side > 0 else 'far/right'}: " + ", ".join(f"{k} {(m[k] - s[k]) / TALL * 100:+.1f}" for k in s) + f"  (iris {s['wide'] / PX:.1f}×{s['high'] / PX:.1f} → {m['wide'] / PX:.1f}×{m['high'] / PX:.1f})")
        for q, colour in ((s, (215, 30, 30)), (m, (30, 80, 220))):
            draw.ellipse((q["x"] - q["wide"] / 2, q["y"] - q["high"] / 2, q["x"] + q["wide"] / 2, q["y"] + q["high"] / 2), outline=colour, width=3)
            if np.isfinite(q["lash_top"]):
                draw.line([(q["lash_in"], q["lash_top"]), (q["lash_out"], q["lash_top"])], fill=colour, width=3)
    draw.text((20, 16), f"{name}: drawing red, model {N} blue, gap in % of the head's height", fill=(0, 0, 0), font=font)
    pair = Image.new("RGB", (W, H))
    pair.paste(a.crop((W // 4, 0, W // 4 + W // 2, H)), (0, 0))
    pair.paste(b.crop((W // 4, 0, W // 4 + W // 2, H)), (W // 2, 0))
    sheet.paste(both, (W * i, 0))
    sheet.paste(pair, (W * i, H))
print("\npart: mean gap without sign, worst (row)")
for part, g in total.items():
    g = np.array(g)
    w = g[np.abs(g[:, 1]).argmax()]
    print(f"  {part:18s} {np.abs(g[:, 1]).mean():.2f} %   {w[1]:+.1f} % (row {w[0]:.0f})")
sheet.resize((W * 3 * 2 // 3, H * 2 * 2 // 3), Image.LANCZOS).save(f".shots/look/{N}-facediff.jpg", quality=90)
