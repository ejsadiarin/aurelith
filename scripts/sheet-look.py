"""Sheets above, model below, at one scale: python3 scripts/sheet-look.py <folder of sheets> <name> → .shots/look/<name>-{body,head}.jpg"""
import sys
from PIL import Image
from sheet_layout import layout
D, N = sys.argv[1], sys.argv[2]
L = layout(D)
B, H4 = L["body"], L["head"]
R = {k: Image.open(f"{D}/{L['files'][k]}").convert("RGB") for k in (B, 4)}
S = 1.72 / L["px"]
def cut(n, cx, mid, tall, wide, h, scale=1.0):
    px = tall / S * scale
    y = L["sole"][B] - mid / S if n != 4 else H4["y0"] + (L["sole"][B] - mid / S - H4["r0"]) * scale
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
    lay([[cut(B, L["middle"][B]["front"], 0.86, 1.8, 0.5, H), mine("front", H), cut(B, L["middle"][B]["left"], 0.86, 1.8, 0.4, H), mine("left", H), cut(B, L["middle"][B]["back"], 0.86, 1.8, 0.5, H), mine("back", H), mine("front34", H)]], f".shots/look/{N}-sheet-body.jpg")
if "head" in want:
    H = 640
    lay([[cut(4, x, 1.54, 0.42, 1.05, H, H4["scale"]) for x in H4["at"]], [mine(v, H) for v in ("face", "face34", "faceleft")]], f".shots/look/{N}-sheet-head.jpg")
