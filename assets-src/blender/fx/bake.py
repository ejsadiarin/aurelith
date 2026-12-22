"""The simulated effects: blender -b --factory-startup -P bake.py -- <name> --out <dir>"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from volume import Sim, args, preview, resize, save, shade, sheet  # noqa: E402

import numpy as np  # noqa: E402

COLS = 8


def pulse(flow, on, off):
    """Emit only between two frames."""
    flow.use_inflow = False
    flow.keyframe_insert("use_inflow", frame=max(1, on - 1))
    flow.use_inflow = True
    flow.keyframe_insert("use_inflow", frame=on)
    flow.use_inflow = False
    flow.keyframe_insert("use_inflow", frame=off)


def burst(res):
    """A fireball: bursts out, rolls up on itself, burns down to dark smoke."""
    s = Sim(res, (3.6, 3.6, 3.6), 80, vorticity=0.1, alpha=0.5, beta=1.6, burning_rate=0.42, flame_smoke=5.0,
            flame_vorticity=0.5, flame_ignition=1.4, flame_max_temp=2.2, use_dissolve_smoke=True, dissolve_speed=60, time_scale=0.42)
    for at, r, v in (((0, 0, 1.3), 0.34, 1.5), ((0.27, 0.1, 1.5), 0.2, 2.1), ((-0.3, -0.08, 1.25), 0.19, 2.3), ((0.05, -0.2, 1.68), 0.17, 1.9)):
        _, f = s.emitter(r, at, fuel_amount=2.4, density=2.6, temperature=1.6, use_initial_velocity=True, velocity_normal=v, velocity_random=1.6)
        pulse(f, 2, 9)
    s.turbulence(5, 0.4, (0.2, 0.1, 1.5), 2.0)
    return s, [2 + i for i in range(64)], dict(absorb=85, heat_gain=9, thin=0.016, albedo=0.07), False


def flame(res):
    """A standing fire that loops: burning ground, torches, fire walls."""
    s = Sim(res, (2.0, 2.0, 2.6), 170, vorticity=0.1, alpha=0.3, beta=3.0, burning_rate=1.0, flame_smoke=0.55,
            flame_vorticity=0.7, flame_ignition=1.5, flame_max_temp=2.6, use_dissolve_smoke=True, dissolve_speed=12)
    for x, y, r in ((0, 0, 0.27), (0.27, 0.05, 0.15), (-0.25, -0.06, 0.17), (0.05, 0.22, 0.13)):
        s.emitter(r, (x, y, 0.1), scale=(1, 1, 0.45), fuel_amount=1.1, density=0.3, temperature=1.5)
    s.turbulence(6, 0.3, (0.1, 0.05, 0.5), 1.5)
    return s, [50 + round(i * 1.2) for i in range(80)], dict(absorb=40, heat_gain=5.5, fade_bottom=False, floor=0.012, soot=0.6, albedo=0.05), True


def puff(res):
    """Dust and steam: a soft cloud that billows out, hangs and thins."""
    s = Sim(res, (3.6, 3.6, 3.6), 100, vorticity=0.16, alpha=0.05, beta=0.35, use_dissolve_smoke=True, dissolve_speed=90, time_scale=0.45)
    for at, r, v in (((0, 0, 1.2), 0.38, 1.35), ((0.38, 0.1, 1.1), 0.23, 1.5), ((-0.36, -0.1, 1.15), 0.25, 1.6), ((0.04, 0, 1.62), 0.23, 1.3)):
        _, f = s.emitter(r, at, kind="SMOKE", density=2.6, temperature=0.4, use_initial_velocity=True, velocity_normal=v, velocity_random=1.2)
        pulse(f, 2, 9)
    s.turbulence(4, 0.4, (0.1, 0.1, 1.3), 1.5)
    return s, [3 + i for i in range(64)], dict(absorb=46, thin=0.12, albedo=0.42), False


def jet(res):
    """Fire thrown sideways (left to right): breath, streams, trails. Loops."""
    s = Sim(res, (4.2, 1.7, 1.9), 130, vorticity=0.1, alpha=0.2, beta=0.7, burning_rate=0.62, flame_smoke=1.5,
            flame_vorticity=0.6, flame_ignition=1.5, flame_max_temp=2.4, use_dissolve_smoke=True, dissolve_speed=20)
    _, f = s.emitter(0.17, (-1.75, 0, 0.85), fuel_amount=2.0, density=1.0, temperature=1.6, use_initial_velocity=True, velocity_random=1.2)
    f.velocity_coord = (9.0, 0, 0)
    s.turbulence(6, 0.3, (-0.4, 0, 0.9), 2.0)
    return s, [40 + round(i * 1.1) for i in range(80)], dict(absorb=60, heat_gain=6.5, floor=0.03, soot=0.7, albedo=0.05), True


a = args()
sim, frames, look, loop = {f.__name__: f for f in (burst, flame, puff, jet)}[a.name](a.res)
light, body = [], []
last = 0
albedo = look.pop("albedo")
thin = look.pop("thin", 0)


def dress(index, density, flame):
    """Shade one frame; one-shot clouds are eaten away from their thin parts as they age."""
    age = max(0.0, (index / len(frames) - 0.35) / 0.65)
    l, b = shade(density, flame, **look, **({"floor": thin * age ** 1.5, "soot": 1 - 0.55 * age} if thin else {}))
    light.append(resize(l, a.size))
    body.append(resize(b, a.size))


os.makedirs(a.out, exist_ok=True)
store = f"{a.out}/{a.name}-grids.npy"
saved = np.load(store, mmap_mode="r") if a.reuse else None
raw = []
for index, frame in enumerate(frames):
    if a.reuse:
        dress(index, *(np.asarray(g, np.float32) for g in saved[index]))
        continue
    # The solver replays: every frame in between has to run too.
    for f in range(last + 1, frame + 1):
        grids = sim.step(f)
    last = frame
    raw.append(np.stack(grids).astype(np.float16))
    dress(index, *grids)
if raw:
    np.save(store, np.stack(raw))
if loop:
    # Cross-dissolve the tail into the head so the sheet loops (premultiplied).
    n = len(light) - 64
    for i in range(n):
        k = (i + 1) / (n + 1)
        ha, ta = body[i][..., :1] * k, body[64 + i][..., :1] * (1 - k)
        total = np.maximum(ha + ta, 1e-4)
        light[i] = (light[i] * ha + light[64 + i] * ta) / total
        merged = (body[i] * ha + body[64 + i] * ta) / total
        merged[..., 0] = (ha + ta)[..., 0]
        body[i] = merged
    light, body = light[:64], body[:64]
save(f"{a.out}/{a.name}-light.png", sheet(light, COLS))
save(f"{a.out}/{a.name}-body.png", sheet(body, COLS))
save(f"{a.out}/{a.name}-preview.png", sheet([preview(light[i], body[i], smoke=(albedo, albedo * 0.93, albedo * 0.88)) for i in range(0, 64, 4)], 4))
print("BAKED", a.name, "edge alpha", round(float(max(b[:, [0, -1], 0].max() for b in body)), 3), "top", round(float(max(b[-1, :, 0].max() for b in body)), 3))
