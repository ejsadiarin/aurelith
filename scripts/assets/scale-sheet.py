"""Brings a turntable sheet of a suit to the scale and the four axes of armour 1's (#295), so that both are read in the same pixels.

  python3 scripts/assets/scale-sheet.py <sheet.png> <out.png> <scale> <sole> <axes f,q,s,b> <cuts c1,c2,c3> [--flip-side] [--flip-quarter]

`scale`: the figure's height against armour 1's (796 px from sole to crown, horns and plumes left out). `sole`: the row it stands on.
`axes`: the column of the figure's middle in each of the four views. `cuts`: the columns between the views. `--flip-*` mirrors a view
that looks to the right; armour 1's look left. Writes <out>, 60 rows taller than armour 1's sheet (TOP=60 of armour-sheet.ts), and
<out>-grid.png with a line every 50 px. The sheets are private: both stay in .cache/.
"""
import sys

from PIL import Image, ImageDraw

W, H, TOP, SOLE = 1774, 887, 60, 830
CUTS, AXES = [0, 480, 900, 1290, W], [265, 683, 1096, 1512]

args = [a for a in sys.argv[1:] if not a.startswith("--")]
src, out, k, sole = args[0], args[1], float(args[2]), float(args[3])
axes, cuts = [float(a) for a in args[4].split(",")], [int(a) for a in args[5].split(",")]
im = Image.open(src).convert("RGB")
ground = im.getpixel((5, 5))
edges = [0, *cuts, im.width]
sheet = Image.new("RGB", (W, H + TOP), ground)
for i in range(4):
    # Only this view: its neighbours reach into its window.
    own = Image.new("RGB", im.size, ground)
    own.paste(im.crop((edges[i], 0, edges[i + 1], im.height)), (edges[i], 0))
    flip = (i == 2 and "--flip-side" in sys.argv) or (i == 1 and "--flip-quarter" in sys.argv)
    w, s = CUTS[i + 1] - CUTS[i], -k if flip else k
    x0, y0 = axes[i] - (AXES[i] - CUTS[i]) * s, sole - (SOLE + TOP) * k
    sheet.paste(own.transform((w, H + TOP), Image.AFFINE, (s, 0, x0, 0, k, y0), Image.BICUBIC, fillcolor=ground), (CUTS[i], 0))
sheet.save(out)
d = ImageDraw.Draw(sheet)
for y in range(-50, H, 50):
    d.line([(0, y + TOP), (W, y + TOP)], fill=(255, 80, 80) if y % 100 == 0 else (255, 190, 190))
    d.text((2, y + TOP), str(y), fill=(255, 255, 255))
for x in AXES:
    d.line([(x, 0), (x, H + TOP)], fill=(0, 160, 0))
sheet.save(out.replace(".png", "-grid.png"))
