"""What a suit's vertices follow when somebody wears it (#295). The suit's own joints, in the sheet's pixels (d from the middle, y down, s in the
side view), in the pose it is modelled in; src/visuals/armour/wear.ts has the same table and lays them upon the wearer's.

A piece's bone: `a` rigid; `a/b` rigid, half way between both; `a>b` runs from one into the next round the joint of b.
`hips>thighs`: a cloth before both legs, each side of it with its own thigh; `cape`: from the chest down the spine, toward the hem more than half with
the thighs.
"""
import numpy as np

from forge import PX, step

LEFT = {
    "Shoulder": (12, 148, 1104), "UpperArm": (79, 166, 1119), "LowerArm": (118, 300, 1116), "Hand": (146, 402, 1083),
    "ThumbMetacarpal": (143, 411, 1063), "ThumbProximal": (134, 430, 1054), "ThumbDistal": (131, 447, 1051),
    "IndexProximal": (155, 444.5, 1057), "IndexIntermediate": (152, 463.5, 1054.5), "IndexDistal": (144, 477, 1053),
    "MiddleProximal": (155, 444.5, 1067.5), "MiddleIntermediate": (152, 465.5, 1066.5), "MiddleDistal": (144, 481, 1066),
    "RingProximal": (155, 444.5, 1078), "RingIntermediate": (152, 464.5, 1078.5), "RingDistal": (144, 479, 1079),
    "LittleProximal": (155, 444.5, 1088), "LittleIntermediate": (152, 461, 1090), "LittleDistal": (144, 473, 1091),
    "UpperLeg": (42, 372, 1090), "LowerLeg": (60, 568, 1092), "Foot": (75, 772, 1106), "Toes": (88, 812, 1050),
}
CENTRE = {"hips": (0, 355, 1092), "spine": (0, 308, 1089), "chest": (0, 268, 1088), "upperChest": (0, 222, 1092), "neck": (0, 133, 1102), "head": (0, 97, 1096)}
JOINTS = {**CENTRE, **{"left" + k: v for k, v in LEFT.items()}, **{"right" + k: (-d, y, s) for k, (d, y, s) in LEFT.items()}}
NAMES = list(JOINTS)
"""The next joint down the limb: which way a bone runs."""
NEXT = {"Shoulder": "UpperArm", "UpperArm": "LowerArm", "LowerArm": "Hand", "Hand": "MiddleProximal", "UpperLeg": "LowerLeg", "LowerLeg": "Foot", "Foot": "Toes"}


def at(name):
    d, y, s = JOINTS[name]
    return np.array([d * PX, (s - 1096) * PX, (830 - y) * PX])


def shared(v, parts):
    """(indices, weights) from {bone: share of each vertex}, the largest four first."""
    w = np.stack([np.broadcast_to(k, (len(v),)) for k in parts.values()], 1).astype(np.float32)
    w = np.pad(w, ((0, 0), (0, max(0, 4 - w.shape[1]))))
    names = np.array([NAMES.index(b) for b in parts] + [0] * (w.shape[1] - len(parts)), np.uint8)
    o = np.argsort(-w, axis=1, kind="stable")[:, :4]
    w = np.take_along_axis(w, o, 1)
    return np.where(w > 0, names[o], 0).astype(np.uint8), w / w.sum(1, keepdims=True)


def weights(bone, v):
    """(indices, weights) of up to two bones for the vertices `v` (metres, z up)."""
    n = len(v)
    d, y = v[:, 0] / PX, 830 - v[:, 2] / PX
    if bone == "hips>thighs":
        k, left = 0.85 * step(347, 467, y), np.clip(0.5 + d / 130, 0, 1)
        return shared(v, {"hips": 1 - k, "leftUpperLeg": k * left, "rightUpperLeg": k * (1 - left)})
    if bone == "cape":
        low, hip, leg, left = step(200, 320, y), step(310, 430, y), 0.6 * step(390, 660, y), step(-80, 80, d)
        return shared(v, {"upperChest": 1 - low, "spine": low * (1 - hip), "hips": low * hip * (1 - leg), "leftUpperLeg": low * hip * leg * left, "rightUpperLeg": low * hip * leg * (1 - left)})
    i, w = np.zeros((n, 4), np.uint8), np.zeros((n, 4), np.float32)
    for q in ("/", ">"):
        if q in bone:
            a, b = bone.split(q)
            break
    else:
        a, b, q = bone, bone, ""
    i[:, 0], i[:, 1] = NAMES.index(a), NAMES.index(b) if q else 0
    if q == "/":
        k = np.full(n, 0.5)
    elif q == ">":
        side = b[:4] if b.startswith("left") else b[:5] if b.startswith("right") else ""
        part = b[len(side):]
        way = at(side + NEXT[part]) - at(b) if part in NEXT else at(b) - at(a)
        s = (v - at(b)) @ (way / np.linalg.norm(way)) / PX
        # A skirt swings out with the thigh little by little; a sleeve bends in a hand's breadth.
        k = 0.85 * step(-25, 95, s) if a == "hips" else step(-14, 14, s) if part != "Toes" else step(-7, 7, s)
    elif bone == "upperChest":
        # Breast and back end at the waist: below the ribs they go with it, or a gap opens over the belt of a shorter body.
        i[:, 1] = NAMES.index("spine")
        k = step(236, 322, 830 - v[:, 2] / PX)
    else:
        k = np.zeros(n)
    w[:, 0], w[:, 1] = 1 - k, k
    return i, w
