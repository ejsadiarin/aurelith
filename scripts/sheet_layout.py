"""Where the figures stand on a character's sheets, for sheet-look.py, sheet-diff.py and sheet-tone.py. A folder of sheets is known by its name."""
import numpy as np

SERAPHINE = dict(
    files={2: "02-outfit-no-coat.png", 3: "03-outfit-full.png", 4: "04-head.png", 6: "06-outfit-full-refined.png"},
    px=981.0,  # her height, sole to crown: the measure of the pictures
    sole={2: 1000.0, 3: 1000.0, 6: 1000.0},
    middle={2: dict(front=260, left=620, back=980), 3: dict(front=264, left=626, back=979), 6: dict(front=251, left=598, back=983)},
    head=dict(at=(281, 765, 1235), scale=2.235, y0=12, r0=19.0), face=dict(crown=19.0, chin=151.0, small=1.0, by="both"), body=3, closed=False)
ELIAN = dict(
    files={1: "01-base-layer.png", 2: "02-inner-outfit.png", 3: "03-full-outfit-and-head.png", 4: "04-heads.png", 5: "05-clothes-hands-boots.png", 6: "06-outfit-refined.png"},
    px=981.0,
    sole={2: 994.0, 3: 997.0, 6: 1004.0},
    middle={2: dict(front=239.5, left=605, back=967), 3: dict(front=220, left=590, back=933), 6: dict(front=238.5, left=610, back=989)},
    head=dict(at=(229, 645, 1129), scale=2.84, y0=496, r0=166.0, wide=225),
    # His head is built 6 % smaller and his eyes sit higher than drawn, both on purpose (docs/CHARACTERS.md): face-diff.py lays him over the drawing by the chin alone,
    # in profile sideways by nose and lips, for the chin stands forward on purpose too.
    face=dict(crown=26.4, chin=166.4, small=0.94, by="chin", lay=(126, 146)), body=6, closed=True)


def layout(folder):
    return ELIAN if "elian" in folder else SERAPHINE


def solid(a, closed=False):
    """What of a picture is the figure. `closed`: white trims are as light as the ground, so only ground that is joined to the edge counts as ground."""
    ground = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3)]), 0)
    d = a - ground
    m = np.abs(d - d.mean(-1, keepdims=True)).max(-1) + np.abs(d.mean(-1)) * 0.6 > (10 if closed else 16)
    if not closed:
        return m
    out = np.zeros(m.shape, bool)
    out[[0, -1]] = True
    out[:, [0, -1]] = True
    out &= ~m
    while True:  # the ground floods in from the edge, a run at a time
        n = out.sum()
        for ax in (0, 1):
            for way in (1, -1):
                q, w = (np.moveaxis(x, ax, 0)[::way] for x in (out, m))
                for i in range(1, len(q)):
                    q[i] |= q[i - 1] & ~w[i]
        if out.sum() == n:
            return ~out
