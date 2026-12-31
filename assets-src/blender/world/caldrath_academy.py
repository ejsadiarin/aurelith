"""The knights' academy of Caldrath (#272), a proud old school of a dragon's country: called by caldrath_castle.py.

A great hall under four stone ribs with a spine along its ridge, a clock tower with a stone dragon climbing it, an
observatory, two wings with arcades round a park, a gatehouse; on the park's right hand, seen from the gate and off the
way to the door, the Oath Wall on a terrace of honour. What stands round it: caldrath_campus.py.
x = y = 0 is the pond's axis, z = 0 the ground; the front with its gate looks to -y. Limits: x ±118, y -52 to
caldrath_campus.behind(x), the curve of the city's wall.
"""
import math

import numpy as np

import caldrath_bloom as bloom
import caldrath_castle as cc
import highbell as hb
from caldrath_castle import GOLD, IVORY, PALE, SLATE, STONE, STONE_S, WARM, WOOD, banner, box, brick, crest, horn, moulding, pointed, put, quad, shade, spin, srgb, tint, turned, wall
from kit import Soup

PINE = (*srgb(0x2F5A43), 0.0)
BRICKS = (*srgb(0xE6D5B6), 1.0)
CLOCK = (*srgb(0xF8F1DF), 0.0)
IRON = (*srgb(0x3B3A40), 0.0)
BRASS = (*srgb(0xC79A4B), 0.0)
RIDGE = (*srgb(0x47587A), 0.0)
# The dragon on the tower is carved from white stone.
HIDE = (0.86, 0.83, 0.77)
I = np.eye(4)
LITE = False

# The Oath Wall's terrace: its middle and its turn. `cd-oath` stands at (0, 4.5) of its frame, 0.5 m up.
OATH = (29.0, 20.5, -38.0)


def both(s, w, q, g, M):
    s.merge(q, M)
    w.merge(g, M)


def near_lancet(s, w, cx, y, foot, hw, tall, lights=2):
    """The castle's window with fewer faces: glass, a pale rim, a post and bars, a sill."""
    n = 6 if hw > 1.2 else 4
    rise = hw * 1.7
    spring = foot + tall - rise
    p = pointed(cx, hw, spring, rise, n)
    v = np.concatenate([[(cx, y, foot + tall * 0.4), (cx - hw, y, foot)], [(q[0], y, q[1]) for q in p], [(cx + hw, y, foot)]])
    m = len(v)
    w.add(v, [[0, i, i + 1] for i in range(1, m - 1)] + [[0, m - 1, 1]], cc.leaded(v, cx, foot, hw, tall), n=np.tile([0, -1.0, 0], (m, 1)))
    moulding(s, cx, hw, foot, spring, rise, y, min(0.42, 0.2 + hw * 0.18), 0.4, PALE, n)
    flat = lambda a, b, z0, z1, o: quad(s, (a, y - o, z0), (b, y - o, z0), (b, y - o, z1), (a, y - o, z1), PALE, (0, -1, 0))
    if lights > 1:
        flat(cx - 0.13, cx + 0.13, foot, spring + rise * 0.25, 0.2)
        for sg in (-1, 1):
            moulding(s, cx + sg * hw / 2, hw / 2 - 0.17, foot, spring - 0.4, (hw / 2 - 0.05) * 1.5, y, 0.14, 0.18, PALE, 3)
    for z in np.arange(foot + 1.6, spring, 1.6 if hw < 1.2 else 2.1):
        flat(cx - hw, cx + hw, z - 0.05, z + 0.05, 0.08)
    brick(s, I, cx - hw - 0.5, cx + hw + 0.5, y - 0.6, y, foot - 0.35, foot, PALE)


def far_lancet(s, w, cx, y, foot, hw, tall, lights=2):
    """From across the city a window is its glass in a pale rim."""
    k = hw * 1.7
    for o, m, c, d in ((s, 0.36, PALE, 0.04), (w, 0.0, None, 0.08)):
        h = hw + m
        v = np.array([(cx - h, y - d, foot - m), (cx + h, y - d, foot - m), (cx + h, y - d, foot + tall - k), (cx, y - d, foot + tall + m * 1.4), (cx - h, y - d, foot + tall - k)])
        o.add(v, [[0, 1, 2], [0, 2, 4], [4, 2, 3]], cc.leaded(v, cx, foot, hw, tall) if o is w else c, n=np.tile([0, -1.0, 0], (5, 1)))


lancet = near_lancet


# ---------------------------------------------------------------- the dragon's part


def claw(s, base, lean, tall, r, bend=0.55, col=IVORY):
    """An ivory horn, as on the castle."""
    horn(s, base, lean, tall, r, col, bend, 1 if LITE else 4)


def spines(s, M, x0, x1, z, tall, n, lean=-1, even=False):
    """The plates of a dragon's back along a ridge that runs along x: highest in the middle, all leaning one way."""
    q = Soup()
    n = max(3, n // 2) if LITE else n
    for i in range(n):
        u = (i + 0.5) / n
        x = x0 + (x1 - x0) * u
        h = tall * (1.0 if even else 0.5 + 0.5 * math.sin(math.pi * u))
        a, b, t = h * 0.42, h * 0.55, h * 0.13
        base = [np.array(p) for p in ((x + lean * a, 0, z - 0.5), (x, t, z - 0.5), (x - lean * a, 0, z - 0.5), (x, -t, z - 0.5))]
        mid = [np.array(p) for p in ((x + lean * (a + 0.02 * h), 0, z + h * 0.5), (x + lean * h * 0.2, t * 0.6, z + h * 0.55), (x + lean * h * 0.0, 0, z + h * 0.62), (x + lean * h * 0.2, -t * 0.6, z + h * 0.55))]
        tip = np.array((x + lean * b * 1.35, 0, z + h))
        for j in range(4):
            k = (j + 1) % 4
            o = (base[j] + base[k]) / 2 - [x, 0, z - 0.5]
            f = np.array([o[0] * 0.3, o[1] * 6 if abs(o[1]) > 1e-6 else 0, 0.05])
            quad(q, base[j], base[k], mid[k], mid[j], IVORY, f)
            c = np.cross(mid[k] - mid[j], tip - mid[j])
            c = c / np.linalg.norm(c) * (1 if c @ f > 0 else -1)
            q.add(np.array([mid[j], mid[k], tip]), [[0, 1, 2]], IVORY, n=np.tile(c, (3, 1)))
    s.merge(q, M)


def dragon_wing(s, M, root, tips, face, r=0.3, hollow=0.2, cols=(HIDE, (0.80, 0.72, 0.62), (0.66, 0.57, 0.48))):
    """A spread wing: round fingers from one root, skin in bows between them."""
    from caldrath_statues import limb
    q = Soup()
    root, face = np.array(root, float), np.array(face, float) / np.linalg.norm(face)
    tips = [np.array(t, float) for t in tips]
    k = 4 if LITE else 6
    for i, t in enumerate(tips):
        mid = (root + t) / 2 + face * r * 0.4
        limb(q, [(*root, r * 1.3), (*mid, r), (*t, r * 0.3)] if not LITE else [(*root, r * 1.3), (*t, r * 0.4)], k, cols[0])
        if i == 0:
            continue
        p = tips[i - 1]
        m = 3 if LITE else 6
        hem = [p + (t - p) * u + (root - p - (t - p) * u) * hollow * 4 * u * (1 - u) for u in np.linspace(0, 1, m + 1)]
        for a, b in zip(hem, hem[1:]):
            for sg in (-1, 1):
                q.add(np.array([root, a, b]) + face * 0.02 * sg, [[0, 1, 2]], (*cols[1 if sg > 0 else 2], 0.0), n=np.tile(face * sg, (3, 1)))
    s.merge(q, M)


def tube(s, line, r, out, n, col, flat=1.0):
    """A body along a line, its section known from the side that looks away from the wall."""
    t = np.gradient(line, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    u = out - t * (out * t).sum(1, keepdims=True)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    v = np.cross(t, u)
    a = np.arange(n) * math.tau / n
    k = np.cos(a)[None, :, None] * u[:, None] * flat + np.sin(a)[None, :, None] * v[:, None]
    from caldrath_statues import skin
    skin(s, line[:, None] + k * np.asarray(r)[:, None, None], col)
    return u


def dragon_head(s, M):
    """A dragon's head three units long, its nose to -y, its neck behind it at the origin."""
    from caldrath_statues import skin
    q = Soup()
    n = 6 if LITE else 12
    a = np.arange(n) * math.tau / n
    # y, half width, middle's height, half height
    for rows, col in (
        (((0.45, 0.5, 0.0, 0.56), (0.0, 0.72, 0.1, 0.66), (-0.55, 0.8, 0.16, 0.6), (-1.0, 0.6, 0.12, 0.47), (-1.7, 0.42, 0.02, 0.33), (-2.4, 0.4, -0.02, 0.33), (-2.85, 0.3, -0.06, 0.25), (-3.0, 0.1, -0.1, 0.1)), HIDE),
        (((0.1, 0.4, -0.45, 0.3), (-0.6, 0.55, -0.62, 0.26), (-1.5, 0.36, -0.72, 0.18), (-2.3, 0.27, -0.76, 0.15), (-2.65, 0.08, -0.72, 0.08)), tuple(0.93 * c for c in HIDE)),
    ):
        skin(q, [np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.8 * w, np.full(n, y), m + np.sin(a) * h], 1) for y, w, m, h in rows], col)
    for sg in (-1, 1):
        claws = (((sg * 0.42, 0.0, 0.5), (sg * 0.35, 1.0), 1.3, 0.24, 1.2), ((sg * 0.68, 0.1, 0.1), (sg * 0.7, 1.0), 0.6, 0.17, 1.5), ((sg * 0.62, 0.1, -0.25), (sg * 0.7, 1.0), 0.3, 0.14, 2.2), ((sg * 0.18, -2.6, 0.2), (0, 0.5), 0.42, 0.1, 0.6))
        for b, l_, t, r, k in claws[: 1 if LITE else 4]:
            claw(q, b, l_, t, r, bend=k)
        if LITE:
            continue
        # A heavy brow over a golden eye, and the teeth.
        brow = [(sg * 0.5, -1.35, 0.42), (sg * 0.8, -0.95, 0.5), (sg * 0.84, -0.4, 0.6), (sg * 0.6, -0.4, 0.8), (sg * 0.45, -1.0, 0.62)]
        q.add(np.array(brow), [[0, 1, 2], [0, 2, 3], [0, 3, 4]], (*HIDE, 0.0), n=np.tile([sg * 0.5, -0.3, 0.8], (5, 1)))
        for x_, y_, h_, c in ((0.0, 0.0, 0.11, GOLD), (0.012, 0.0, 0.11, IRON)):
            k = 0.03 if c is IRON else 0.17
            e = [(sg * (0.79 + x_ + 0.3 * u * k), -0.93 + u * k, 0.33 + v * h_) for u, v in ((-1, 0), (0, -1), (1, 0.1), (0, 1))]
            quad(q, *e, c, (sg, -0.3, 0))
        for i in range(5):
            y = -1.2 - i * 0.33
            x = sg * (0.5 - i * 0.04)
            v = np.array([(x, y - 0.08, -0.24), (x, y + 0.08, -0.24), (x, y, -0.55)])
            q.add(np.concatenate([v, v - [sg * 0.02, 0, 0]]), [[0, 1, 2], [3, 4, 5]], IVORY, n=np.array([[sg, 0, 0.0]] * 3 + [[-sg, 0, 0.0]] * 3))
    s.merge(q, M)


def aim(at, to, size):
    """A frame at `at` whose -y looks to `to`."""
    f = np.array(to, float) - np.array(at, float)
    f /= np.linalg.norm(f)
    x = np.cross(-f, [0, 0, 1.0])
    x /= np.linalg.norm(x)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x * size, -f * size, np.cross(x, -f) * size, at
    return M


# ---------------------------------------------------------------- what every house has


def roof(s, M, x0, x1, half, z, rise, crest=True, spine=0.0, horns=False, sides=5):
    """Slates over a range, its ridge along x; stone gables close it. `spine`: a dragon's back that high; `horns`: on its gables."""
    q = Soup()
    for sg in (-1, 1):
        n = 1 if LITE else sides
        xs = np.linspace(x0, x1, n + 1)
        for a, b in zip(xs, xs[1:]):
            quad(q, (a, sg * (half + 0.8), z - 0.5), (b, sg * (half + 0.8), z - 0.5), (b, 0, z + rise), (a, 0, z + rise), SLATE, (0, sg * rise, half))
        brick(q, I, x0, x1, *sorted((sg * (half + 0.45), sg * (half + 0.95))), z - 0.95, z - 0.45, PALE)
    for x, sg in ((x0, -1), (x1, 1)):
        v = np.array([(x, -half, z - 0.4), (x, half, z - 0.4), (x, 0, z + rise)])
        q.add(v, [[0, 1, 2]], STONE, n=np.tile([float(sg), 0, 0], (3, 1)))
        for k in (-1, 1):
            a, b = np.array([x, k * (half + 1.0), z - 0.7]), np.array([x, 0, z + rise + 0.35])
            o = np.array([sg * 0.3, 0, 0])
            quad(q, a + o, b + o, b + o - [0, 0, 0.9], a + o - [0, 0, 0.75], PALE, (sg, 0, 0))
            quad(q, a + o, b + o, b - o * 2, a - o * 2, PALE, (0, k, 1))
            if horns and not LITE:
                claw(q, (x + sg * 0.1, k * (half + 0.7), z - 0.6), (0, k), half * 0.24, half * 0.045, 0.7)
        if horns:
            claw(q, (x, 0, z + rise - 0.2), (sg, 0), half * 0.42, half * 0.06 + 0.1, 0.75)
        else:
            spin(q, [(0.28, z + rise), (0.16, z + rise + 0.6), (0.36, z + rise + 1.0), (0.001, z + rise + 2.0)], 8, GOLD, (x, 0, 0))
    if crest:
        brick(q, I, x0, x1, -0.16, 0.16, z + rise - 0.2, z + rise + 0.22, RIDGE)
    if spine:
        spines(q, I, x0 + 1.2, x1 - 1.2, z + rise + 0.1, spine, max(4, round((x1 - x0) / spine / 1.15)))
    s.merge(q, M)


def dormer(s, w, M, x, half, z, rise):
    """A small lit gable halfway up the slates, on the side that looks to -y."""
    q, g = Soup(), Soup()
    y = -half * 0.62
    foot = z + rise * 0.38 + 0.3
    brick(q, I, x - 0.95, x + 0.95, y, y + half * 0.5, foot - 0.8, foot + 1.9, STONE)
    lancet(q, g, x, y - 0.01, foot + 0.2, 0.42, 1.75, lights=1)
    for sg in (-1, 1):
        quad(q, (x + sg * 1.25, y - 0.35, foot + 1.6), (x + sg * 1.25, y + half * 0.5, foot + 1.6), (x, y + half * 0.62, foot + 3.3), (x, y - 0.35, foot + 3.3), SLATE, (sg, 0, 0.8))
    q.add(np.array([(x - 0.95, y - 0.01, foot + 1.9), (x + 0.95, y - 0.01, foot + 1.9), (x, y - 0.01, foot + 3.2)]), [[0, 1, 2]], STONE, n=np.tile([0, -1.0, 0], (3, 1)))
    both(s, w, q, g, M)


def turret(s, w, x, y, r, top, cone, face=0.0, horns=0, cloth=False):
    """A round stair tower under a steep cap; `horns` of ivory curl up round its eaves; `cloth`: its front stays free for a banner."""
    at = (x, y, 0)
    n = 10 if LITE else 18
    spin(s, [(r * 1.12, -5), (r * 1.08, 1.0), (r, 1.6), (r, top)], n, BRICKS, at)
    for z in (top * 0.48, top - 0.5):
        spin(s, [(r, z), (r + 0.3, z + 0.15), (r + 0.3, z + 0.55), (r, z + 0.7)], n, PALE, at)
    spin(s, [(r * 1.24, top), (r * 0.72, top + cone * 0.34), (0.08, top + cone)], n - 2, SLATE, at, smooth_=False)
    spin(s, [(0.26, top + cone - 0.6), (0.12, top + cone), (0.3, top + cone + 0.5), (0.001, top + cone + 2.4)], 5 if LITE else 8, GOLD, at)
    for i in range(horns):
        a = math.radians(face - 90 + 360 * (i + 0.5) / horns)
        d = np.array([math.cos(a), math.sin(a)])
        claw(s, (x + d[0] * r * 1.04, y + d[1] * r * 1.04, top - 0.5), d, r * 0.95, r * 0.13, 0.5)
    for z, deg in ((2.4, 0), *(((top * 0.55, 0),) if r > 3 and not cloth else ()), (top * 0.55, 90), (top * 0.55, -90), (top - 4.2, 45), (top - 4.2, -45)):
        q, g = Soup(), Soup()
        lancet(q, g, 0, 0, z, 0.38, 2.6, lights=1)
        both(s, w, q, g, turned(face + deg, x, y) @ turned(0, 0, -r * 0.985))


def ivy(s, M, x, z, wide, high, seed):
    if LITE:
        return
    q = Soup()
    bloom.climber(q, x, -0.06, z, wide * 1.3, high, seed, 0.03)
    s.merge(q, M)


def door(s, cx, y, hw, spring, rise, col=WOOD, n=5):
    """Two wooden leaves behind a pale arch, on a wall that faces -y."""
    p = np.concatenate([[(cx - hw, 0)], pointed(cx, hw, spring, rise, n), [(cx + hw, 0)]])
    v = np.concatenate([[(cx, y, spring * 0.6)], [(a, y, b) for a, b in p]])
    s.add(v, [[0, k, k + 1] for k in range(1, len(v) - 1)], col, n=np.tile([0, -1.0, 0], (len(v), 1)))


def buttress(s, x, y, foot_out, top, wide=0.55, horned=True):
    """A folded wing against the wall: a stout foot, a hollow curve up to the eaves, an ivory claw on it. The wall faces -y."""
    lo = top * 0.42
    brick(s, I, x - wide, x + wide, y - foot_out, y + 0.1, -5, lo, STONE)
    brick(s, I, x - wide - 0.12, x + wide + 0.12, y - foot_out - 0.15, y + 0.1, lo - 0.15, lo + 0.3, PALE)
    m = 1 if LITE else 5
    line = [(y - foot_out * ((1 - t) ** 2 * 0.95 + 0.16), lo + 0.3 + (top - lo) * t) for t in np.linspace(0, 1, m + 1)]
    k = wide * 0.72
    for (a, za), (b, zb) in zip(line, line[1:]):
        quad(s, (x - k, a, za), (x + k, a, za), (x + k, b, zb), (x - k, b, zb), PALE, (0, -1, 0.4))
        for sg in (-1, 1):
            quad(s, (x + sg * k, a, za), (x + sg * k, y, za), (x + sg * k, y, zb), (x + sg * k, b, zb), STONE, (sg, 0, 0))
    if horned:
        claw(s, (x, y - foot_out * 0.2, top + 0.2), (0, -1), top * 0.2, 0.42, 0.5)


def arcade(s, w, M, x0, x1, bays, depth, eave, seed, floor=5.0):
    """A range's front to the yard: pointed arches with a walk behind them, a storey of windows above. Its face is y = 0."""
    q, g = Soup(), Soup()
    step = (x1 - x0) / bays
    mid = [x0 + (i + 0.5) * step for i in range(bays)]
    hw = step / 2 - 0.55
    spring, rise = floor - 2.4, 1.7
    n = 2 if LITE else 5
    wall(q, x0, x1, -3, floor, 0, 0.8, [(m, hw, -3, spring, rise) for m in mid], BRICKS, back=not LITE, n=n)
    for m in mid:
        moulding(q, m, hw, 0, spring, rise, 0, 0.26, 0.14, PALE, n)
    for i in range(0 if LITE else bays + 1):
        x = x0 + i * step
        spin(q, [(0.42, -0.4), (0.42, 0.35), (0.26, 0.6), (0.26, spring - 0.4), (0.44, spring)], 6, PALE, (x, -0.12, 0))
    # The walk: a floor, a wall with doors behind, a ceiling.
    quad(q, (x0, 0.06, 0.12), (x1, 0.06, 0.12), (x1, depth, 0.12), (x0, depth, 0.12), cc.FLOOR, (0, 0, 1))
    quad(q, (x0, 0.06, -0.6), (x1, 0.06, -0.6), (x1, 0.06, 0.12), (x0, 0.06, 0.12), STONE_S, (0, -1, 0))
    for x, sg in ((x0, -1), (x1, 1)):
        quad(q, (x, 0.06, -0.6), (x, depth, -0.6), (x, depth, 0.12), (x, 0.06, 0.12), STONE_S, (sg, 0, 0))
    quad(q, (x0, depth, 0), (x1, depth, 0), (x1, depth, floor), (x0, depth, floor), tint(BRICKS, 0.86), (0, -1, 0))
    quad(q, (x0, 0.8, floor - 0.05), (x1, 0.8, floor - 0.05), (x1, depth, floor - 0.05), (x0, depth, floor - 0.05), (*shade(srgb(0x6E4F38), 0.9), 0.0), (0, 0, -1))
    for i, m in enumerate(mid):
        if i % 3 == 1:
            door(q, m, depth - 0.05, 0.75, 1.8, 1.05)
    quad(q, (x0, 0, floor), (x1, 0, floor), (x1, 0, eave), (x0, 0, eave), BRICKS, (0, -1, 0))
    brick(q, I, x0, x1, -0.22, 0.1, floor - 0.1, floor + 0.3, PALE)
    for m in mid:
        lancet(q, g, m, -0.02, floor + 1.2, 0.66, eave - floor - 2.2, lights=1)
    s.merge(q, M)
    w.merge(g, M)
    rnd = np.random.default_rng(seed)
    for i in range(2, bays, 4):
        ivy(s, M, x0 + i * step, 0, 0.75, rnd.uniform(3.8, eave - 0.8), seed * 10 + i)


# ---------------------------------------------------------------- the school


HALL = (44.0, 55.7, 78.7, 21.0, 17.0)


def hall(s, w):
    x, y0, y1, eave, rise = HALL
    bays = 14
    step = 2 * x / bays
    brick(s, I, -x, x, y0, y1, -5, eave, BRICKS)
    brick(s, I, -x - 0.4, x + 0.4, y0 - 0.4, y1 + 0.4, -5, 1.1, STONE_S)
    ribs = (18.86, 31.43)
    for deg, y in ((0, y0), (180, -y1)):
        front = deg == 0
        q, g = Soup(), Soup()
        for i in range(bays):
            u = -x + (i + 0.5) * step
            if front and abs(u) < 9.6:
                continue
            lancet(q, g, u, y - 0.02, 6.6, 1.75, 12.0, lights=2 if front else 1)
            if front or i % 2:
                lancet(q, g, u, y - 0.02, 1.7, 0.75, 3.0, lights=1)
        for i in range(bays + 1):
            u = -x + i * step
            if (front and abs(u) < 7) or min(abs(abs(u) - k) for k in ribs) < 1:
                continue
            buttress(q, u, y, 2.6, eave - 1.0)
        brick(q, I, -x, x, y - 0.35, y + 0.1, 5.4, 5.8, PALE)
        brick(q, I, -x, x, y - 1.05, y - 0.95, eave - 1.0, eave - 0.55, GOLD)
        both(s, w, q, g, turned(deg))
    mid, half = (y0 + y1) / 2, (y1 - y0) / 2
    M = turned(0, 0, mid)
    roof(s, M, -x - 0.4, x + 0.4, half, eave, rise, spine=3.0, horns=True, sides=8)
    for u in (-37.7, -25.1, -12.6, 12.6, 25.1, 37.7):
        dormer(s, w, M, u, half, eave, rise)
    # Four ribs over it, smaller sisters of the castle's arches.
    for k, top in ((ribs[0], 86.0), (ribs[1], 78.0)):
        for sg in (-1, 1):
            q = Soup()
            cc.rib(q, 0, 23.6, 33.0, top, 5.0, 5.0)
            horn(q, (0, 0, top + 1.0), (0, 1), 10.0, 1.9, IVORY, bend=0.7, n=2 if LITE else 5)
            for e in (-1, 1):
                horn(q, (e * 15.4, 0, top - 21.0), (e * 0.7, 0.7), 7.0, 1.4, IVORY, bend=0.6, n=1 if LITE else 4)
                brick(q, I, *sorted((e * 18, e * 22)), -1.3, 1.3, 24.0, 28.0, STONE)
            S = np.diag([0.6, 0.6, 0.6, 1.0])
            # The rib spans the hall's depth; its horn leans away from the tower.
            s.merge(q, turned(-90 * sg, sg * k, mid) @ S)
            # On its front pier the school's cloth, and a dragon's head that looks over the park.
            banner(s, I, sg * k, 18.6, 2.3, 6.6, y=mid - 16.0)
            dragon_head(s, aim((sg * k, mid - 15.4, 21.3), (sg * k * 0.93, mid - 30, 17.0), 1.05))
    # A great pointed window in each gable's end.
    for deg in (90, -90):
        q, g = Soup(), Soup()
        lancet(q, g, 0, -0.02, 6.0, 3.0, 17.5)
        both(s, w, q, g, turned(deg, math.copysign(x, deg), mid))
    for i, u in enumerate((-40.9, 22.0, 40.9)):
        ivy(s, turned(0, 0, y0), u + 1.9, 0, 1.2, (12, 9, 14)[i], 500 + i)


TOWER = 52.7


def clock_tower(s, w):
    """In the middle of the hall's front: the door under a crest between two wings, the clock, the bell, and the country's highest school roof."""
    s_, w_ = s, w
    s, w = Soup(), Soup()
    r, y, top = 6.2, 0.0, 41.0
    M = I
    brick(s, M, -r - 0.8, -3.6, -r - 0.8, r + 0.8, -5, 2.0, STONE_S)
    brick(s, M, 3.6, r + 0.8, -r - 0.8, r + 0.8, -5, 2.0, STONE_S)
    brick(s, M, -r, r, -r + 2.6, r, -5, top, BRICKS)
    q = Soup()
    wall(q, -r, r, -5, top, -r, -r + 2.7, [(0, 2.7, -5, 4.0, 4.0)], BRICKS, back=False, n=3 if LITE else 8)
    for k, c in ((0.0, PALE), (0.55, GOLD)):
        moulding(q, 0, 2.7 + k, 0, 4.0, 4.0 + k * 0.9, -r, 0.5 if c is PALE else 0.16, 0.35, c, 3 if LITE else 8)
    door(q, 0, -r + 2.55, 2.7, 4.0, 4.0, n=8)
    for x in (-1.8, -0.9, 0.0, 0.9, 1.8):
        quad(q, (x - 0.05, -r + 2.5, 0.1), (x + 0.05, -r + 2.5, 0.1), (x + 0.05, -r + 2.5, 5.4), (x - 0.05, -r + 2.5, 5.4), IRON, (0, -1, 0))
    quad(q, (-2.7, -r, 0.1), (2.7, -r, 0.1), (2.7, -r + 2.6, 0.1), (-2.7, -r + 2.6, 0.1), cc.FLOOR, (0, 0, 1))
    s.merge(q, M)
    for sx in (-1, 1):
        for sy in (-1, 1):
            brick(s, M, *sorted((sx * (r - 0.9), sx * (r + 0.75))), *sorted((sy * (r - 0.9), sy * (r + 0.75))), -5, top - 9, STONE)
            brick(s, M, *sorted((sx * (r - 0.8), sx * (r + 0.4))), *sorted((sy * (r - 0.8), sy * (r + 0.4))), top - 9, top + 9.6, STONE)
            claw(s, (sx * (r - 0.2), sy * (r - 0.2), top + 9.4), (sx * 0.7, sy * 0.7), 6.2, 0.8, 0.42)
    for z in (11.0, 22.0, 30.0, top):
        brick(s, M, -r - 0.45, r + 0.45, -r - 0.45, r + 0.45, z - 0.5, z, PALE)
    # Over the door the country's dragon, two stone wings spread beside it.
    crest(s, M, 0, -r - 0.6, 15.9, 5.6, IVORY)
    a = np.linspace(0, math.tau, 13 if LITE else 25)
    q = Soup()
    v = np.stack([np.cos(a) * 3.5, np.full(len(a), -r - 0.5), 15.9 + np.sin(a) * 3.5], 1)
    q.add(np.concatenate([[(0, -r - 0.5, 15.9)], v]), [[0, i, i + 1] for i in range(1, len(a))], PINE, n=np.tile([0, -1.0, 0], (len(a) + 1, 1)))
    hb.arc(q, 0, 15.9, 3.4, 3.9, -r - 0.75, -r, GOLD, 0, math.tau, 12 if LITE else 24)
    s.merge(q, M)
    for sg in (-1, 1):
        dragon_wing(s, M, (sg * 3.1, -r - 1.0, 12.4), [(sg * x_, -r - 1.0 - 0.09 * x_, z_) for x_, z_ in ((5.4, 21.6), (8.6, 20.0), (10.2, 16.6), (9.4, 13.2), (6.6, 11.4))], (0, -1, 0), 0.26)
    for deg in (0, 90, 180, 270):
        q, g = Soup(), Soup()
        T = turned(deg)
        if deg:
            for x in (-2.2, 2.2):
                lancet(q, g, x, -r - 0.02, 13.0, 0.9, 7.5, lights=1)
        if deg != 180:
            # The clock, six metres and a half across, twelve marks, ten past ten.
            zc = 35.3
            n = 16 if LITE else 32
            a = np.linspace(0, math.tau, n, endpoint=False)
            q.add(np.concatenate([[(0, -r - 0.25, zc)], np.stack([np.cos(a) * 3.0, np.full(n, -r - 0.25), zc + np.sin(a) * 3.0], 1)]), [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)], CLOCK, n=np.tile([0, -1.0, 0], (n + 1, 1)))
            hb.arc(q, 0, zc, 3.0, 3.5, -r - 0.55, -r, PALE, 0, math.tau, n)
            hb.arc(q, 0, zc, 3.5, 3.72, -r - 0.62, -r, GOLD, 0, math.tau, n)
            for i in range(12):
                t = i * math.tau / 12
                d, k_ = np.array([math.sin(t), 0, math.cos(t)]), np.array([math.cos(t), 0, -math.sin(t)])
                c = np.array([0, -r - 0.32, zc])
                k = 0.16 if i % 3 == 0 else 0.09
                quad(q, c + d * 2.2 - k_ * k, c + d * 2.2 + k_ * k, c + d * 2.75 + k_ * k, c + d * 2.75 - k_ * k, PINE, (0, -1, 0))
            for t, ln, k in ((math.radians(305), 1.55, 0.17), (math.radians(60), 2.3, 0.11)):
                d, k_ = np.array([math.sin(t), 0, math.cos(t)]), np.array([math.cos(t), 0, -math.sin(t)])
                c = np.array([0, -r - 0.38, zc])
                quad(q, c - d * 0.5 - k_ * k, c - d * 0.5 + k_ * k, c + d * ln + k_ * k * 0.4, c + d * ln - k_ * k * 0.4, IRON, (0, -1, 0))
        # The belfry, open to the wind.
        n = 2 if LITE else 6
        wall(q, -r + 0.6, r - 0.6, top, top + 9.6, -r + 0.4, -r + 1.2, [(x, 1.35, top + 1.2, top + 5.2, 2.4) for x in (-2.1, 2.1)], BRICKS, n=n)
        for x in (-2.1, 2.1):
            moulding(q, x, 1.35, top + 1.2, top + 5.2, 2.4, -r + 0.4, 0.3, 0.2, PALE, n)
        brick(q, I, -r - 0.3, r + 0.3, -r - 0.3, -r + 1.0, top + 9.3, top + 10.0, PALE)
        both(s, w, q, g, T)
    spin(s, [(1.5, top + 3.2), (1.35, top + 3.5), (1.0, top + 5.0), (0.5, top + 5.7), (0.001, top + 5.8)], 14, GOLD)
    z = top + 10.0
    spin(s, [(r * 1.44, z - 0.1), (r * 0.98, z + 5.0), (0.2, z + 21)], 4, SLATE, (0, 0, 0), smooth_=False, turn=math.pi / 4)
    spin(s, [(0.6, z + 20), (0.25, z + 21), (0.8, z + 22), (0.2, z + 23), (0.001, z + 27)], 10, GOLD)
    both(s_, w_, s, w, turned(0, 0, TOWER) @ np.diag([1.3, 1.3, 1.3, 1.0]))
    dragon(s_)


def dragon(s):
    """A dragon of white stone round the clock tower: its tail over the door's crest, its wings behind the belfry, its head over the park."""
    keys = np.array([
        # angle (0 = the right side, counted toward the front), height, body's radius
        (-14, 22.0, 0.05), (30, 25.5, 0.35), (70, 30.0, 0.62), (110, 34.2, 0.85), (150, 37.0, 1.1), (190, 38.6, 1.4), (225, 41.5, 1.75), (255, 48.0, 2.1), (280, 55.0, 2.5), (305, 60.0, 2.5), (335, 63.0, 2.3), (365, 65.6, 1.95), (388, 67.6, 1.6),
    ], float)
    m = 26 if LITE else 74
    u = np.linspace(0, len(keys) - 1, m)
    k = np.stack([np.interp(u, np.arange(len(keys)), keys[:, i]) for i in range(3)], 1)
    for _ in range(3):
        k[1:-1] = (k[:-2] + k[1:-1] * 2 + k[2:]) / 4
    a = np.radians(-k[:, 0])
    c, q_ = np.cos(a), np.sin(a)
    sq = (np.abs(c) ** 7 + np.abs(q_) ** 7) ** (-1 / 7)
    d = 9.0 + k[:, 2] * 0.72
    line = np.stack([c * sq * d, 60.0 + q_ * sq * d, k[:, 1]], 1)
    out = np.stack([c, q_, np.zeros(m)], 1)
    # The neck leaves the corner and bends out over the park.
    end = line[-1]
    neck = np.array([(0.6, -3.2, 2.4), (-0.8, -6.6, 5.4), (-3.6, -8.8, 8.2), (-6.2, -10.8, 8.6), (-8.0, -13.0, 7.2)]) + end
    t = np.linspace(0, 1, 6 if LITE else 18)
    pts = np.concatenate([[end], neck])
    s_ = t * (len(pts) - 1)
    curve = np.stack([np.interp(s_, np.arange(len(pts)), pts[:, i]) for i in range(3)], 1)
    for _ in range(3):
        curve[1:-1] = (curve[:-2] + curve[1:-1] * 2 + curve[2:]) / 4
    line = np.concatenate([line, curve[1:]])
    out = np.concatenate([out, np.array([out[-1] * (1 - q) + np.array([0, -0.3, 1.0]) * q for q in t[1:]])])
    r = np.concatenate([k[:, 2], np.interp(t[1:], [0, 1], [1.6, 1.4])])
    for _ in range(4):
        line[1:-1] = (line[:-2] + line[1:-1] * 2 + line[2:]) / 4
        out[1:-1] = (out[:-2] + out[1:-1] * 2 + out[2:]) / 4
    q = Soup()
    u = tube(q, line, r, out, 6 if LITE else 16, HIDE)
    # The spine's plates, larger toward the shoulders.
    step = 3 if LITE else 1
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    far = 3.0
    while far < run[-1] - 0.8:
        i = int(np.searchsorted(run, far))
        h = r[i] * 0.95 + 0.35
        t_ = line[i] - line[i - 1]
        t_ /= np.linalg.norm(t_)
        up = u[i] * 0.75 + np.array([0, 0, 0.66])
        up = up - t_ * (up @ t_)
        up /= np.linalg.norm(up)
        side = np.cross(t_, up)
        p = line[i] + up * r[i] * 0.86
        A, B, tip = p + t_ * h * 0.5, p - t_ * h * 0.5, p + up * h - t_ * h * 0.75
        for sg in (-1, 1):
            C = p + side * sg * h * 0.16
            for e0, e1 in ((A, C), (C, B)):
                n = np.cross(e1 - e0, tip - e0)
                n = n / np.linalg.norm(n)
                q.add(np.array([e0, e1, tip]), [[0, 1, 2]], IVORY, n=np.tile(n if n @ side * sg > 0 else -n, (3, 1)))
        far += h * 1.25 * step
    dragon_head(q, aim(line[-1] + [0.1, 0.3, 0.1], line[-1] + [-1.3, -3.0, -1.75], 2.75))
    # Wings, raised behind the belfry.
    for sg in (-1, 1):
        dragon_wing(q, turned(0, 0, 60.0), (sg * 6.0, 11.2, 57.5), [(sg * x, 11.2 + 0.12 * x, z) for x, z in ((15.5, 86.0), (22.0, 80.0), (25.5, 71.5), (24.0, 63.5), (17.5, 57.0))], (0, -1, 0), 0.62, 0.17)
        claw(q, (sg * 15.4, 60.0 + 13.0, 85.6), (sg, 0), 3.4, 0.5, 0.5)
    # Four feet that hold on to the corners.
    from caldrath_statues import limb
    for (x, y, z), (kx, ky, kz), (fx, fy, fz) in (
        ((-5.0, 70.8, 46.5), (-9.6, 72.0, 47.4), (-9.6, 67.6, 43.8)), ((6.0, 71.4, 54.0), (10.6, 73.0, 50.0), (9.4, 68.8, 46.0)),
        ((10.6, 64.0, 61.6), (13.6, 60.4, 58.6), (9.8, 57.6, 55.6)), ((9.8, 54.0, 65.2), (9.8, 49.2, 62.4), (6.6, 50.9, 58.2)),
    ):
        limb(q, [(x, y, z, 1.5), ((x + kx) / 2, (y + ky) / 2, (z + kz) / 2 + 0.3, 1.25), (kx, ky, kz, 0.85), (fx, fy, fz, 0.55)], 5 if LITE else 9, HIDE)
        for e in (-0.6, 0.0, 0.6):
            if not LITE:
                f = np.array([fx, fy, fz])
                side = np.array([0.0, 1.0, 0]) if abs(fx) > 9 else np.array([1.0, 0, 0])
                v = [f + side * (e - 0.22), f + side * (e + 0.22), f + side * e + (np.array([0, 60.0, fz]) - f) * 0.05 - [0, 0, 1.5]]
                n = -np.array([0, 60.0, fz]) + f
                n = n / np.linalg.norm(n)
                o = n * 0.35
                q.add(np.array(v) + o, [[0, 1, 2]], IVORY, n=np.tile(n, (3, 1)))
    # Shaped round a tower at y = 60.
    s.merge(q, turned(0, 0, TOWER - 60.0))


def observatory(s, w):
    """Where the pupils learn the sky: a round tower beside the hall, a gallery held by horns, a dome with its shutter open."""
    x, y, r = -55.0, 62.5, 6.6
    at = (x, y, 0)
    n = 12 if LITE else 22
    spin(s, [(r * 1.14, -5), (r * 1.1, 1.0), (r, 1.7), (r, 30.0), (r * 1.3, 32.5), (r * 1.3, 33.6), (0.01, 33.6)], n, BRICKS, at)
    for z in (11.0, 21.5):
        spin(s, [(r, z), (r + 0.35, z + 0.15), (r + 0.35, z + 0.6), (r, z + 0.75)], n, PALE, at)
    spin(s, [(r * 1.3, 32.5), (r * 1.36, 32.7), (r * 1.36, 33.4), (r * 1.3, 33.7)], n, GOLD, at)
    spin(s, [(r * 0.98, 33.6), (r * 0.98, 38.0), (r * 1.06, 38.2), (r * 1.06, 38.8), (r, 38.9)], n, PALE, at)
    for i in range(8):
        a = math.radians(45 * i + 22.5)
        d = np.array([math.cos(a), math.sin(a)])
        claw(s, (x + d[0] * r * 1.24, y + d[1] * r * 1.24, 33.2), d, 4.6, 0.62, 0.42)
        q, g = Soup(), Soup()
        lancet(q, g, 0, -r * 0.985, (4.0, 13.5, 24.0)[i % 3], 0.6, 4.4, lights=1)
        lancet(q, g, 0, -r * 0.985, 34.4, 0.55, 2.7, lights=1)
        both(s, w, q, g, turned(45 * i, x, y))
    # The dome, its shutter open to the park's sky; brass looks out.
    m = 5 if LITE else 9
    e = np.linspace(0, math.pi / 2, m)
    k = 16 if not LITE else 10
    q = Soup()
    for i in range(k):
        a0, a1 = (math.tau * (j - 0.5) / k for j in (i, i + 1))
        P = lambda a, t: np.array([math.cos(a) * r * math.cos(t), math.sin(a) * r * math.cos(t), 38.8 + 7.4 * math.sin(t)])
        for t0, t1 in zip(e, e[1:]):
            if i == 0 and 0.25 < (t0 + t1) / 2 < 1.35:
                c = IRON
                quad(q, P(a0, t0) * [0.8, 0.8, 1], P(a1, t0) * [0.8, 0.8, 1], P(a1, t1) * [0.8, 0.8, 1], P(a0, t1) * [0.8, 0.8, 1], c, P((a0 + a1) / 2, (t0 + t1) / 2) - [0, 0, 38.8])
                continue
            quad(q, P(a0, t0), P(a1, t0), P(a1, t1), P(a0, t1), SLATE, P((a0 + a1) / 2, (t0 + t1) / 2) - [0, 0, 38.8])
        if i % 2 == 0 and not LITE:
            for t0, t1 in zip(e, e[1:]):
                o = np.array([-math.sin(a0), math.cos(a0), 0]) * 0.13
                quad(q, P(a0, t0) * 1.0 + o + P(a0, t0) * [0.02, 0.02, 0], P(a0, t0) - o + P(a0, t0) * [0.02, 0.02, 0], P(a0, t1) * 1.002 - o, P(a0, t1) * 1.002 + o, GOLD, P(a0, (t0 + t1) / 2) - [0, 0, 38.8])
    from caldrath_statues import limb
    limb(q, [(1.0, 0, 40.4, 0.75), (4.6, 0, 43.2, 0.75), (4.7, 0, 43.3, 0.95), (8.6, 0, 46.3, 0.95), (8.7, 0, 46.4, 0.7)], 6 if LITE else 12, BRASS[:3])
    s.merge(q, turned(-62, x, y))
    spin(s, [(0.7, 45.9), (0.3, 46.6), (0.55, 47.2), (0.001, 50)], 8, GOLD, at)


def wings(s, w):
    """Lecture rooms on one side, the masters' on the other; under an arch in the middle of each a way out to the yards."""
    inner, outer, eave, rise, floor = 50.0, 64.0, 11.4, 8.6, 5.6
    deep = outer - inner
    for sg in (-1, 1):
        for part, (y0, y1) in enumerate(((-36.0, -2.0), (9.0, 54.5))):
            long, mid = y1 - y0, (y0 + y1) / 2
            n = round(long / 4.6)
            # Local x runs along the wing, its yard side is y = 0.
            M = turned(90 * -sg, sg * inner, mid)
            arcade(s, w, M, -long / 2, long / 2, n, 3.8, eave, 7 + sg + part * 3, floor)
            brick(s, M, -long / 2, long / 2, 3.9, deep, -5, eave, BRICKS)
            for e in (-1, 1):
                # The ends above the walk.
                quad(s, *[(M @ [e * long / 2, yy, zz, 1])[:3] for yy, zz in ((0, floor), (3.8, floor), (3.8, eave), (0, eave))], BRICKS, (M[:3, :3] @ [e, 0, 0]))
            q, g = Soup(), Soup()
            for i in range(n - 1):
                u = -long / 2 + (i + 0.5) * long / (n - 1)
                lancet(q, g, u, -0.02, 1.7, 0.78, 3.3, lights=1)
                lancet(q, g, u, -0.02, 6.9, 0.66, 3.0, lights=1)
            for i in range(0, n, 2):
                buttress(q, -long / 2 + i * long / (n - 1), 0, 1.5, eave - 1.0, 0.45, horned=False)
            brick(q, I, -long / 2, long / 2, -0.22, 0.1, 5.4, 5.8, PALE)
            both(s, w, q, g, turned(90 * sg, sg * outer, mid))
            R = turned(90 * -sg, sg * (inner + deep / 2), mid)
            roof(s, R, -long / 2, long / 2, deep / 2, eave, rise, spine=1.5, horns=True)
            for u in (-long * 0.3, 0, long * 0.3):
                dormer(s, w, R, u, deep / 2, eave, rise)
        # The way through: an arch with the dragon over it.
        T = turned(90 * -sg, sg * (inner + 4.0), 3.5)
        q = Soup()
        wall(q, -5.6, 5.6, -3, 9.4, 0, 2.0, [(0, 3.3, -3, 3.4, 3.2)], BRICKS, n=2 if LITE else 6)
        for deg in (0, 180):
            t = Soup()
            moulding(t, 0, 3.3, 0, 3.4, 3.2, 0, 0.4, 0.25, PALE, 2 if LITE else 6)
            brick(t, I, -5.6, 5.6, -0.3, 0.1, 9.0, 9.5, PALE)
            q.merge(t, turned(deg, 0, 0 if deg == 0 else 2.0))
        for x in (-2.6, 2.6):
            claw(q, (x, 1.0, 9.3), (math.copysign(1, x), 0), 2.8, 0.4, 0.6)
        crest(q, I, 0, -0.1, 8.0, 1.5)
        s.merge(q, T)
        turret(s, w, sg * 57.0, -41.0, 5.6, 19.0, 14.0, horns=6)
    turret(s, w, 55.0, 62.0, 6.2, 32.0, 18.0, horns=6)
    observatory(s, w)


def gatehouse(s, w):
    y, eave, floor = -41.0, 9.6, 5.2
    for sg in (-1, 1):
        a, b = sorted((sg * 9.6, sg * 54.0))
        n = 9
        arcade(s, w, turned(180, 0, y + 4.6), *sorted((-a, -b)), n, 3.4, eave, 30 + sg, floor)
        q, g = Soup(), Soup()
        brick(q, I, a, b, -4.6, 1.1, -5, eave, BRICKS)
        brick(q, I, a, b, -4.95, -4.5, -5, 1.0, STONE_S)
        brick(q, I, a, b, -4.82, -4.5, 5.2, 5.6, PALE)
        for i in range(n):
            u = a + (i + 0.5) * (b - a) / n
            lancet(q, g, u, -4.62, 1.7, 0.78, 3.2, lights=1)
            lancet(q, g, u, -4.62, 6.4, 0.6, 2.3, lights=1)
            if i and i % 2 == 0:
                buttress(q, a + i * (b - a) / n, -4.6, 1.3, eave - 0.8, 0.42, horned=False)
        both(s, w, q, g, turned(0, 0, y))
        roof(s, turned(0, 0, y), a, b, 4.6, eave, 6.2, spine=1.3)
        ivy(s, turned(0, 0, y - 4.6), a + 7 if sg > 0 else b - 7, 0, 1.0, 7.8, 60 + sg)
        turret(s, w, sg * 9.6, y - 5.0, 3.2, 20.5, 11.0, horns=5, cloth=True)
        # The realm's own red at the gate.
        with cloth(RED):
            banner(s, turned(0, sg * 9.6, y - 8.62), 0, 16.0, 2.5, 7.4)
    M = turned(0, 0, y)
    q = Soup()
    top = 17.0
    n = 3 if LITE else 8
    wall(q, -8.4, 8.4, -5, top, -6.0, 6.0, [(0, 4.9, -5, 4.8, 5.6)], BRICKS, n=n)
    for deg in (0, 180):
        t, g = Soup(), Soup()
        moulding(t, 0, 4.9, 0, 4.8, 5.6, -6.0, 0.65, 0.4, PALE, n)
        moulding(t, 0, 5.55, 0, 4.8, 6.35, -6.0, 0.22, 0.48, GOLD, n)
        brick(t, I, -8.4, 8.4, -6.3, -5.9, top - 0.7, top, PALE)
        crest(t, I, 0, -6.12, 14.4, 3.9)
        lancet(t, g, 0, -6.05, 18.2, 0.8, 3.4, lights=1)
        q.merge(t, turned(deg))
        w.merge(g, M @ turned(deg))
    s.merge(q, M)
    roof(s, M @ turned(90), -6.2, 6.2, 8.4, top, 9.5, spine=2.0, horns=True)
    # Two wings folded back over the gate, as on a knight's helm.
    for sg in (-1, 1):
        dragon_wing(s, M, (sg * 5.6, -5.6, top - 0.6), [(sg * x, -5.6 + 0.15 * x, z) for x, z in ((8.2, 31.0), (11.8, 28.6), (14.6, 24.8), (15.0, 20.6))], (0, -1, 0), 0.36, 0.16)
    for sg in (-1, 1):
        dragon_head(s, M @ aim((sg * 6.7, -6.2, 15.0), (sg * 7.2, -20, 8.0), 0.8))
    # Both gate leaves stand open: a school that hides nothing.
    for sg in (-1, 1):
        brick(s, M, *sorted((sg * 4.88, sg * 4.65)), -5.6, -1.2, 0.1, 6.2, WOOD)


def oath_wall(s, w):
    """Every graduate's name. A bow of pale stone under two raised wings on a terrace of honour, open to the park; six horned columns go on with its line."""
    q_, w_ = Soup(), Soup()
    s_, s = s, q_
    cy, R, high = -5.0, 16.0, 5.6
    n = 7
    span = math.radians(100)
    # Two steps of a quarter metre all round, a floor with a star of darker stone.
    k = 24 if LITE else 48
    spin(s, [(13.6, -1.0), (13.6, 0.25), (12.9, 0.25), (12.9, 0.5), (0.01, 0.5)], k, cc.FLOOR, smooth_=False)
    if not LITE:
        for r0, r1, c in ((9.0, 9.5, STONE_S), (3.0, 3.3, GOLD)):
            for i in range(32):
                a, b = i * math.tau / 32, (i + 1) * math.tau / 32
                quad(s, *[(math.cos(t) * r, math.sin(t) * r, 0.515) for t, r in ((a, r0), (b, r0), (b, r1), (a, r1))], c, (0, 0, 1))
        crest(s, np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0.515], [0, 0, 0, 1.0]]), 0, 0, -4.2, 5.0, (*srgb(0xA9977A), 0.0))
    for i in range(n):
        a = (i - (n - 1) / 2) * span / n
        half = R * math.tan(span / n / 2) + 0.03
        T = turned(-math.degrees(a), math.sin(a) * R, cy + math.cos(a) * R)
        tall = high + 0.5 + 1.3 * (1 - abs(i - 3) / 3)
        q = Soup()
        brick(q, I, -half, half, -0.6, 0.6, -1, tall, STONE)
        brick(q, I, -half - 0.05, half + 0.05, -0.95, 0.95, -1, 1.05, STONE_S)
        brick(q, I, -half - 0.08, half + 0.08, -0.85, 0.85, tall, tall + 0.4, PALE)
        for k in (-1, 1):
            t = Soup()
            hw, foot, spring, rise = half - 0.36, 1.4, tall - 1.9, 1.3
            moulding(t, 0, hw, foot, spring, rise, -0.6, 0.16, 0.1, PALE, 2 if LITE else 6)
            # The names: rows of small cut marks, no two alike.
            rnd = np.random.default_rng(100 + i * 2 + (k > 0))
            z = spring + 0.35
            while z > foot + 0.25 and not LITE and k < 0:
                for c in (-1, 1):
                    x = c * hw / 2 - hw * 0.4
                    end = x + hw * rnd.uniform(0.45, 0.78)
                    while x < end:
                        l_ = rnd.uniform(0.09, 0.3)
                        quad(t, (x, -0.625, z), (x + l_, -0.625, z), (x + l_, -0.625, z + 0.085), (x, -0.625, z + 0.085), (*srgb(0x8B7A5E), 0.0) if rnd.random() > 0.06 else GOLD, (0, -1, 0))
                        x += l_ + 0.06
                z -= 0.23
            q.merge(t, turned(0 if k < 0 else 180))
        s.merge(q, T)
    # Columns with ivory horns, three a side, a low balustrade between them.
    spots = []
    for sg in (-1, 1):
        for i, deg in enumerate((60.0, 86.0, 112.0)):
            a = math.radians(90 - sg * deg)
            x, y = math.cos(a) * 12.0, math.sin(a) * 12.0
            spots.append((sg, x, y))
            h = 7.4 - i * 1.0
            spin(s, [(0.95, 0.4), (0.95, 0.95), (0.62, 1.2), (0.52, h - 0.6), (0.85, h), (0.85, h + 0.35), (0.01, h + 0.35)], 6 if LITE else 12, PALE, (x, y, 0))
            claw(s, (x, y, h + 0.2), (math.cos(a), math.sin(a)), 2.9 - i * 0.35, 0.44, -0.55)
    for (g0, xa, ya), (g1, xb, yb) in zip(spots, spots[1:]):
        if g0 != g1:
            continue
        long = math.hypot(xb - xa, yb - ya) - 1.6
        T = turned(math.degrees(math.atan2(yb - ya, xb - xa)), (xa + xb) / 2, (ya + yb) / 2)
        brick(s, T, -long / 2, long / 2, -0.22, 0.22, 1.25, 1.45, PALE)
        for x in np.linspace(-long / 2 + 0.25, long / 2 - 0.25, 3 if LITE else 7):
            spin(s, [(0.16, 0.5), (0.1, 0.8), (0.14, 1.25)], 4 if LITE else 6, PALE, tuple((T @ [x, 0, 0, 1])[:3]))
    # Two wings rise over the middle, a sword between them, point down.
    top = high + 2.1
    y = cy + R
    for sg in (-1, 1):
        dragon_wing(s, turned(0, 0, y), (sg * 0.4, 0, top), [(sg * x, 0, top + z) for x, z in ((1.9, 6.0), (4.0, 5.2), (5.6, 3.5), (6.0, 1.3))], (0, -1, 0), 0.2, 0.15)
    M = turned(0, 0, y)
    brick(s, M, -0.17, 0.17, -0.12, 0.12, top - 0.2, top + 4.2, IVORY)
    brick(s, M, -1.0, 1.0, -0.17, 0.17, top + 4.2, top + 4.5, GOLD)
    brick(s, M, -0.12, 0.12, -0.12, 0.12, top + 4.5, top + 5.6, GOLD)
    s_.merge(s, turned(OATH[2], OATH[0], OATH[1]))


def flame():
    """The oath's flame before the wall: a piece of its own, for it burns by day too."""
    s, w = Soup(), Soup()
    at = (0, 0, 0)
    spin(s, [(1.3, -0.5), (1.3, 0.3), (0.5, 0.5), (0.36, 1.1), (1.0, 1.55), (1.05, 1.75), (0.85, 1.75), (0.8, 1.6), (0.01, 1.55)], 14, PALE, at)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        horn(s, (math.cos(a) * 0.85, math.sin(a) * 0.85, 1.5), (math.cos(a), math.sin(a)), 0.95, 0.13, IVORY, 0.35, 3)
    for dx, dy, h, r in ((0, 0, 1.7, 0.42), (0.28, 0.1, 1.0, 0.26), (-0.25, -0.12, 1.15, 0.28)):
        spin(w, [(0.001, 1.6), (r, 1.95), (r * 0.6, 1.7 + h * 0.6), (0.001, 1.65 + h)], 7, WARM, (dx, dy, 0))
    put("cd-oath", s)
    put("cd-oath-glass", w)


RED = cc.CRIMSON


class cloth:
    """Banners in another colour than the realm's red."""

    def __init__(self, col):
        self.col = col

    def __enter__(self):
        self.kept, cc.CRIMSON = cc.CRIMSON, self.col

    def __exit__(self, *_):
        cc.CRIMSON = self.kept


class level:
    """With the light version's windows and without its small things (tag "-lite"); blocks here have sharp edges."""

    def __init__(self, tag):
        self.tag = tag

    def __enter__(self):
        global LITE, lancet
        self.kept = lancet, cc.box
        LITE = bool(self.tag)
        cc.box = lambda s, x0, x1, y0, y1, z0, z1, col, bevel=0: brick(s, I, x0, x1, y0, y1, z0, z1, col)
        if LITE:
            lancet = far_lancet

    def __exit__(self, *_):
        global LITE, lancet
        LITE = False
        lancet, cc.box = self.kept


def make():
    # Pine green is the school's own colour (the pupils wear it): its banners are not the realm's red.
    with cloth(PINE):
        for tag in ("", "-lite"):
            with level(tag):
                s, w = Soup(), Soup()
                for part in (hall, clock_tower, wings, gatehouse, oath_wall):
                    n = s.tris() if s.v else 0
                    part(s, w)
                    print("  ", part.__name__, s.tris() - n)
                put(f"cd-academy{tag}", s)
                bloom.put(f"cd-academy{tag}-bloom", put, s)
                put(f"cd-academy{tag}-glass", w)
    flame()
    import caldrath_campus

    caldrath_campus.make()
