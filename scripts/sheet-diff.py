"""How far a model's pictures (scripts/sheet-look.ts, in the drawing's stance) are from its sheet, measured:
python3 scripts/sheet-diff.py <folder of sheets> <name> <2|3|6> → .shots/look/<name>-diff<sheet>.jpg (sheet, both outlines, model), widths and colours by row."""
import sys
import numpy as np
from PIL import Image
D, N, K = sys.argv[1], sys.argv[2], int(sys.argv[3])
IM = np.asarray(Image.open(f"{D}/{ {2: '02-outfit-no-coat.png', 3: '03-outfit-full.png', 6: '06-outfit-full-refined.png'}[K] }").convert("RGB")).astype(float)
HIGH = 1.8 / 1.72 * 981
MID = 1000 - 0.86 / 1.72 * 981
CX = {2: dict(front=260, left=620, back=980), 3: dict(front=264, left=626, back=979), 6: dict(front=251, left=598, back=983)}[K]
WIDE = dict(front=0.5, left=0.4, back=0.5)


def solid(a):
    ground = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3)]), 0)
    d = a - ground
    return np.abs(d - d.mean(-1, keepdims=True)).max(-1) + np.abs(d.mean(-1)) * 0.6 > 16


rows = []
for v, cx in CX.items():
    w = HIGH * WIDE[v]
    box = (round(cx - w / 2), round(MID - HIGH / 2), round(cx + w / 2), round(MID + HIGH / 2))
    im = Image.new("RGB", (box[2] - box[0], box[3] - box[1]), tuple(IM[3, 3].astype(int)))
    im.paste(Image.fromarray(IM.astype(np.uint8)), (-box[0], -box[1]))
    mine = Image.open(f".shots/look/{N}-{v}.png").convert("RGB").resize(im.size, Image.LANCZOS)
    a, b = np.asarray(im).astype(float), np.asarray(mine).astype(float)
    A, B = solid(a), solid(b)
    both = np.full(a.shape, 250.0)
    both[A & B] = (205, 208, 214)
    both[A & ~B] = (40, 110, 235)  # only the sheet
    both[B & ~A] = (235, 70, 40)  # only the model
    rows.append((im, Image.fromarray(both.astype(np.uint8)), mine))
    print(f"\n{v}: shared {(A & B).sum() / (A | B).sum():.3f}")
    c = a.shape[1] / 2
    for r in range(20, 1000, 35):
        y = round(r - box[1])
        run = lambda m: " ".join(f"{int(p - c)}..{int(q - c)}" for p, q in zip(*[iter(np.nonzero(np.diff(np.concatenate([[0], m[y].astype(int), [0]])))[0])] * 2) if q - p > 3)
        print(f"  {r:4d}  sheet {run(A):42s} model {run(B)}")
h = rows[0][0].height
o = Image.new("RGB", (sum(i.width for t in rows for i in t), h))
x = 0
for t in rows:
    for i in t:
        o.paste(i, (x, 0)); x += i.width
o.save(f".shots/look/{N}-diff{K}.jpg", quality=92)
