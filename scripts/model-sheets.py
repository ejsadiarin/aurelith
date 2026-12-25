"""The pictures of model-sheet.ts laid out: python3 scripts/model-sheets.py <folder of drawings> -> .shots/sheet/out/"""
import json, os, subprocess, sys
from PIL import Image, ImageChops, ImageDraw, ImageFont
D, S, O = sys.argv[1] + "/", ".shots/sheet/", ".shots/sheet/out/"
os.makedirs(O, exist_ok=True)
FONT = subprocess.run(["fc-match", "-f", "%{file}", "sans:bold"], capture_output=True, text=True).stdout
BG = (196, 200, 206)
f = lambda n: ImageFont.truetype(FONT, n)
WHO = [("drawn", "Anime girl, 3D now"), ("seraphine", "Seraphine, 3D now"), ("elian", "Elian, 3D now")]
R = {k: Image.open(D + n).convert("RGB") for k, n in dict(front="04-body-front.jpg", left="08-body-side.jpg", back="02-body-back.jpg", bust="10-bust-four-views.jpg").items()}
TOP = dict(front=(68, 2554, 488), left=(59, 2530, 325), back=(55, 2556, 485))
def ref(view, middle, tall, wide):
    """A drawing cut like the model's picture of the same view."""
    t, b, cx = TOP[view]
    h = b - t
    y = b - middle * h
    hh, ww = tall * h, tall * h * wide
    box = (int(cx - ww / 2), int(y - hh / 2), int(cx + ww / 2), int(y + hh / 2))
    im = Image.new("RGB", (box[2] - box[0], box[3] - box[1]), R[view].getpixel((4, 4)))
    im.paste(R[view], (-box[0], -box[1]))
    return im
def bust(x0, x1, y0=300, y1=1112): return R["bust"].crop((x0, y0, x1, y1))
def mine(who, view): return Image.open(f"{S}{who}-{view}.png").convert("RGB")
def fit(im, w, h):
    k = min(w / im.width, h / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    c = Image.new("RGB", (w, h), im.getpixel((2, 2)))
    c.paste(im, ((w - im.width) // 2, (h - im.height) // 2))
    return c
def grid(name, title, rows, w, h, heads=None, q=90):
    """rows: [(label, [image or None])]; labels over each cell."""
    n = max(len(r) for r in rows)
    L, T, G = 44, 70 if title else 0, 8
    lab = L if any(c and c[0] for r in rows for c in r) else 0
    s = Image.new("RGB", (n * w + (n + 1) * G, T + len(rows) * (h + lab + G) + G), (24, 26, 32))
    d = ImageDraw.Draw(s)
    if title: d.text((G + 8, 14), title, font=f(38), fill="white")
    for j, r in enumerate(rows):
        for i, c in enumerate(r):
            x, y = G + i * (w + G), T + G + j * (h + lab + G)
            if not c: continue
            if lab: d.text((x + 8, y + 8), c[0], font=f(24), fill=(255, 214, 120) if "Drawing" in c[0] else (205, 212, 226))
            if c[1]: s.paste(fit(c[1], w, h), (x, y + lab))
            else:
                d.rectangle((x, y + lab, x + w, y + lab + h), fill=(40, 43, 52)); d.text((x + 20, y + lab + h // 2), "not drawn yet", font=f(26), fill=(140, 146, 160))
    s.save(O + name, quality=q)
    print(name, s.size, os.path.getsize(O + name) // 1024, "KB")
F = (0.5, 1.1, 0.5)
for k, v, t in ((1, "front", "Front"), (2, "back", "Back")):
    grid(f"{k}-{v}.jpg", t, [[("Drawing (target)", ref(v, *F))] + [(l, mine(w, v)) for w, l in WHO]], 560, 1120)
grid("3-sides.jpg", "Left and right", [[("Drawing (target): left", ref("left", *F))] + [(f"{n}: {a}", mine(w, a)) for w, n in (("drawn", "Anime girl"), ("seraphine", "Seraphine"), ("elian", "Elian")) for a in ("left", "right")]], 440, 880)
grid("4-three-quarter.jpg", "Three quarters", [[(f"{n}: {l}", mine(w, a)) for w, n in (("drawn", "Anime girl"), ("seraphine", "Seraphine"), ("elian", "Elian")) for a, l in (("front34l", "front left"), ("front34r", "front right"), ("back34", "back"))]], 360, 720)
B = dict(front=bust(20, 720), three=bust(1900, 2560), left=bust(730, 1290), back=bust(1290, 1900))
def close(name, title, views, refs, w, h):
    grid(name, title, [[("Drawing (target): " + l, r) for (v, l), r in zip(views, refs)]] + [[(f"{lab}: {l}", mine(who, v)) for v, l in views] for who, lab in (("drawn", "Anime girl"), ("seraphine", "Seraphine"), ("elian", "Elian"))], w, h)
lab4 = ("front", "three quarters", "left", "back")
half = lambda im: im.crop((0, 0, im.width, 470))
close("5-face.jpg", "Face and hair, close", list(zip(("face", "face34", "faceleft", "faceback"), lab4)), [half(bust(130, 610)), half(bust(1990, 2430)), half(bust(740, 1190)), half(bust(1370, 1830))], 460, 500)
b_ = (0.68, 0.44, 0.8)
close("6-body.jpg", "Body, close", list(zip(("body", "body34", "bodyleft", "bodyback"), lab4)), [ref("front", *b_), B["three"], ref("left", *b_), ref("back", *b_)], 460, 575)
l_ = (0.25, 0.54, 0.6)
close("7-legs.jpg", "Legs, close", list(zip(("legs", "legs34", "legsleft", "legsback"), lab4)), [ref("front", *l_), None, ref("left", *l_), ref("back", *l_)], 420, 700)
# For the other AI: nothing written on them.
for w, _ in WHO:
    grid(f"send-{w}-full.jpg", "", [[("", mine(w, v)) for v in ("front", "left", "back", "right")]], 700, 1400, q=93)
    grid(f"send-{w}-close.jpg", "", [[("", mine(w, v)) for v in ("face", "face34", "faceleft", "faceback")], [("", mine(w, v)) for v in ("body", "body34", "bodyleft", "bodyback")]], 640, 760, q=93)
grid("send-target-drawing.jpg", "", [[("", ref(v, *F)) for v in ("front", "left", "back")]], 700, 1400, q=93)
grid("send-target-bust.jpg", "", [[("", B[v]) for v in ("front", "left", "back", "three")]], 700, 812, q=93)
for w, _ in WHO:
    j = json.load(open(f"{S}{w}.json")); H, J = j["height"], j["joints"]
    print(w, round(H, 3), {k: round(100 * (1 - J[b][1] / H), 1) for k, b in dict(head="Head", neck="neck_01", shoulder="upperarm_l", hip="thigh_l", knee="calf_l", ankle="foot_l", wrist="hand_l").items()}, "shoulder joints wide %", round(200 * J["upperarm_l"][0] / H, 1), "hip joints", round(200 * J["thigh_l"][0] / H, 1))
    im = mine(w, "front"); bg = Image.new("RGB", im.size, im.getpixel((3, 3)))
    m = ImageChops.difference(im, bg).convert("L").point(lambda p: 255 if p > 14 else 0); bb = m.getbbox(); print("  silhouette", bb, "of", im.size)
