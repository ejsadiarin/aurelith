"""The owner's own work on the base bodies, done by hand in Blender (#262). `scripts/hand-model.sh make|take|look seraphine|elian`.

A body goes out with every point numbered (`HAND_OUT`), is sculpted and painted in <who>.blend, and comes back as what was changed:
how far each point moved, a see-through paint layer, and any further mesh as a garment. The builders lay that over their own shapes,
but only when asked (`HAND_ON=1`, as `take` does): every normal build and every outfit uses the bodies as the scripts make them.
All of it lives in `HAND` (~/personal/aurelith-models), outside this public repository.
"""
import os
import sys

import numpy as np

DIR = os.path.expanduser(os.environ.get("HAND", "~/personal/aurelith-models"))


def merged(v):
    """Points that lie on each other are one for the sculptor: (one of each, which one every point is)."""
    _k, first, i = np.unique(np.round(v * 2e4).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return first, i.ravel()


def _read(who):
    path = f"{DIR}/{who}.hand.npz"
    return np.load(path) if "HAND_ON" in os.environ and os.path.exists(path) else None


def shaped(who, v, f, uv):
    """The body's points as the owner left them."""
    first, i = merged(v)
    if "HAND_OUT" in os.environ:
        np.savez_compressed(os.environ["HAND_OUT"], v=v[first], f=i[f], uv=uv[f])
        print("hand: body written to", os.environ["HAND_OUT"])
        sys.exit(0)
    q = _read(who)
    if q is None:
        return v
    if len(q["move"]) != len(first):
        sys.exit(f"hand: {who}'s body has {len(first)} points now and had {len(q['move'])} when it was edited; nothing was built")
    print(f"hand: {int((np.abs(q['move']).max(1) > 1e-5).sum())} points of {who} moved by hand")
    return v + q["move"][i]


def painted(who, paint):
    """The body's paint with the owner's layer over it."""
    q = _read(who)
    if q is None or not q["paint"][..., 3].any():
        return paint
    from kit import sample

    img = q["paint"].astype(np.float32)
    img[..., :3] *= img[..., 3:] / 255  # so that no edge takes the colour of what is see-through

    def over(p):
        c = paint(p).copy()
        s = sample(img, p.uv[:, 0] * img.shape[1], p.uv[:, 1] * img.shape[0])
        c[:, :3] = c[:, :3] * (1 - s[:, 3:] / 255) + s[:, :3]
        return c

    return over


def clothes(who, h, bv, bw):
    """Every garment of the owner's, held by the body beneath it."""
    from kit import near, sample

    q = _read(who)
    for k in range(int(q["garments"]) if q is not None else 0):
        v, img = q[f"v{k}"], q[f"img{k}"].astype(np.float32)
        size = min(max(img.shape[:2]), 700)
        h.chart(f"hand{k}", size, size, lambda p, img=img: sample(img, p.uv[:, 0] * img.shape[1], p.uv[:, 1] * img.shape[0])[:, :3])
        h.put(f"hand{k}", v, q[f"f{k}"], np.clip(q[f"uv{k}"], 0, 1), f"hand{k}", near(h.rig, v, bv, bw, 8).done(), "cloth", n=q[f"n{k}"])
        print(f"hand: garment {q[f'name{k}']}, {len(q[f'f{k}'])} triangles")
