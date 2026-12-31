"""Where one can sit in Caldrath (#284): every bench, stool and chair of its models, as numbers for the game.

blender -b -P assets-src/blender/world/caldrath_seats.py -- src/world/kingdom/seats.json

It runs the builders themselves without making a mesh, so a moved bench moves its seat. Each seat: x to the side, height of the
seat over the floor, z ahead of the piece, and which way one looks (0: the way its front looks), as the game counts them.
"""

import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import highbell as hb
import kit
import numpy as np

SEATS = {}
_merge = kit.Soup.merge


def merge(self, other, matrix=None, tint=None):
    M = np.eye(4) if matrix is None else np.array(matrix, float)
    for p, d in getattr(other, "seats", []):
        note(self, (M @ [*p, 1])[:3], (M[:3, :3] @ d))
    return _merge(self, other, matrix, tint)


def note(s, at, look):
    if not hasattr(s, "seats"):
        s.seats = []
    s.seats.append((np.array(at, float), np.array(look, float)))


def put(name, s, *rest):
    for p, d in getattr(s, "seats", []):
        # The model's front is -y; in the game it is +z.
        SEATS.setdefault(name, []).append([round(float(p[0]), 2), round(float(p[2]), 2), round(float(-p[1]), 2), round(math.atan2(d[0], -d[1]), 2)])


kit.Soup.merge = merge
hb.put = put
import caldrath as cd

sys.modules["caldrath"] = cd


def along(long, every=0.85):
    n = max(1, int((long - 0.3) / every))
    return [(i - (n - 1) / 2) * every for i in range(n)]


def seated(module, name, spots):
    """After `name` has built its bench, says where one sits on it."""
    build = getattr(module, name)

    def both(s, *a, **k):
        out = build(s, *a, **k)
        spots(s, *a, **k)
        return out

    setattr(module, name, both)


def moved(s, M, spots):
    M = np.array(M, float)
    for p, d in spots:
        note(s, (M @ [*p, 1])[:3], M[:3, :3] @ np.array(d, float))


seated(cd, "bench", lambda s, x, y, long=1.5: [note(s, (x + u, y - 0.04, 0.5), (0, -1, 0)) for u in along(long)])


def stools(s, x, y, seed):
    for i in range(3):
        a = seed + i * math.tau / 3
        note(s, (x + math.cos(a) * 0.85, y + math.sin(a) * 0.85, 0.49), (-math.cos(a), -math.sin(a), 0))


seated(cd, "table", stools)

import caldrath_castle

sys.modules["caldrath_castle"] = caldrath_castle
import caldrath_campus as campus
import caldrath_city
import caldrath_lodge as lodge
import caldrath_more
import caldrath_shops as shops

seated(lodge, "bench", lambda s, M, long=2.0, back=False: moved(s, M, [((u, -0.02, 0.48), (0, -1, 0)) for u in along(long)]))
seated(lodge, "chair", lambda s, M, col: moved(s, M, [((0, 0.06, 0.48), (0, 1, 0))]))


def cafe(s, x, y, z, seed, cloth=0, turn=0.0):
    rnd = np.random.default_rng(seed)
    for i in range(2):
        b, off = turn + i * math.pi + rnd.uniform(-0.12, 0.12), rnd.uniform(-14, 14)
        a = b + math.radians(off)
        note(s, (x + math.cos(b) * 0.84, y + math.sin(b) * 0.84, z + 0.5), (-math.cos(a), -math.sin(a), 0))


seated(shops, "cafe_table", cafe)
_park = campus.park


def park(s):
    _park(s)
    px, py = campus.POND[:2]
    for deg in (-120, -60, -30, -150, 70, 110, 135, 156):
        a = math.radians(deg)
        for u in (-0.55, 0.55):
            p = (px + math.cos(a) * 16.6 - math.sin(a) * u, py + math.sin(a) * 16.6 + math.cos(a) * u, 0.54)
            note(s, p, (-math.cos(a), -math.sin(a), 0))


campus.park = park
kit.fresh(kit.Mood())
cd.common("cd-common-a", 7.0, 7.6, 3.1, 2.9, 4.6, 1)
cd.common("cd-common-b", 9.0, 8.0, 3.0, 2.8, 4.8, 2, cross=False, shop="fruit")
cd.tavern()
caldrath_more.make()
caldrath_city.make()
campus.make()
shops.make()
SEATS["cd-yard-bench"] = [[-0.5, 0.5, 0.02, 0], [0.5, 0.5, 0.02, 0]]
SEATS["cd-yard-seat"] = [[-0.42, 0.5, 0.02, 0], [0.42, 0.5, 0.02, 0]]
out = {k: v for k, v in sorted(SEATS.items()) if not k.endswith(("-lite", "-block", "-glass", "-bloom", "-warm"))}
with open(sys.argv[sys.argv.index("--") + 1], "w") as f:
    f.write("{\n" + ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in out.items()) + "\n}\n")
print({k: len(v) for k, v in out.items()})
