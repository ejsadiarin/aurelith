"""Sheets above, model below, at one scale: python3 scripts/sheet-look.py <folder of sheets> <name> → .shots/look/<name>-{body,head}.jpg"""
import sys
from PIL import Image
D, N = sys.argv[1], sys.argv[2]
R = {k: Image.open(f"{D}/{f}").convert("RGB") for k, f in {2: "02-outfit-no-coat.png", 3: "03-outfit-full.png", 4: "04-head.png"}.items()}
S = 1.72 / 981
def cut(n, cx, mid, tall, wide, h, scale=1.0, y0=1000.0):
    px = tall / S * scale
    y = y0 - mid / S if n != 4 else 12 + (1000 - mid / S - 19) * 2.235
    b = (cx - px * wide / 2, y - px / 2, cx + px * wide / 2, y + px / 2)
    im = Image.new("RGB", (round(px * wide), round(px)), R[n].getpixel((3, 3)))
    im.paste(R[n], (-round(b[0]), -round(b[1])))
    return im.resize((round(h * wide), h), Image.LANCZOS)
def mine(v, h):
    im = Image.open(f".shots/look/{N}-{v}.png").convert("RGB")
    return im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
def lay(rows, out):
    W = max(sum(i.width + 6 for i in r) for r in rows)
    o = Image.new("RGB", (W, sum(r[0].height + 6 for r in rows)), (20, 22, 28))
    y = 0
    for r in rows:
        x = 0
        for i in r: o.paste(i, (x, y)); x += i.width + 6
        y += r[0].height + 6
    o.save(out, quality=91); print(out, o.size)
want = sys.argv[3].split(",") if len(sys.argv) > 3 else ["body", "head"]
if "body" in want:
    H = 1000
    lay([[cut(3, 264, 0.86, 1.8, 0.5, H), mine("front", H), cut(3, 626, 0.86, 1.8, 0.4, H), mine("left", H), cut(3, 979, 0.86, 1.8, 0.5, H), mine("back", H), mine("front34", H)]], f".shots/look/{N}-sheet-body.jpg")
if "head" in want:
    H = 640
    lay([[cut(4, 281, 1.54, 0.42, 1.05, H, 2.235), cut(4, 765, 1.54, 0.42, 1.05, H, 2.235), cut(4, 1235, 1.54, 0.42, 1.05, H, 2.235)], [mine(v, H) for v in ("face", "face34", "faceleft")]], f".shots/look/{N}-sheet-head.jpg")
