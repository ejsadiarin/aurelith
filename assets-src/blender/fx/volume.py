"""Bake a Mantaflow gas simulation into lit flipbook frames.

The raw voxel grids are read straight from the solver and projected here with
numpy, so a frame holds data instead of a picture:

    light.png  R lit from the right · G lit from above · B lit from the left · A lit from below
    body.png   R opacity · G heat (0 = cold smoke, 1 = white-hot) · B lit from the front · A depth (0 = near)

The game relights them with the real sun and colours the heat (src/visuals/vfx/volume).
"""
import argparse
import math
import os
import sys
import tempfile

import bpy
import numpy as np


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("--out", required=True)
    ap.add_argument("--size", type=int, default=256)
    ap.add_argument("--res", type=int, default=96)
    ap.add_argument("--reuse", action="store_true", help="shade the grids saved by the last run instead of simulating")
    return ap.parse_args(argv)


class Sim:
    def __init__(self, res, size=(2, 2, 2), frames=80, **settings):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.frame_start, scene.frame_end = 1, frames
        scene.render.fps = 30
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, size[2] / 2))
        self.domain = bpy.context.object
        self.domain.scale = size
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        mod = self.domain.modifiers.new("fluid", "FLUID")
        mod.fluid_type = "DOMAIN"
        d = self.settings = mod.domain_settings
        d.domain_type = "GAS"
        d.cache_type = "REPLAY"
        d.cache_directory = tempfile.mkdtemp(prefix="aurelith-fluid-")
        d.cache_frame_start, d.cache_frame_end = 1, frames
        d.resolution_max = res
        d.use_adaptive_domain = False
        for side in ("bottom", "top", "left", "right", "front", "back"):
            setattr(d, f"use_collision_border_{side}", False)
        for key, value in settings.items():
            setattr(d, key, value)

    def emitter(self, radius, at, kind="FIRE", scale=(1, 1, 1), **settings):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=radius, location=at)
        obj = bpy.context.object
        obj.scale = scale
        mod = obj.modifiers.new("fluid", "FLUID")
        mod.fluid_type = "FLOW"
        f = mod.flow_settings
        f.flow_type, f.flow_behavior = kind, "INFLOW"
        for key, value in settings.items():
            setattr(f, key, value)
        return obj, f

    def turbulence(self, strength, size, at=(0, 0, 0), noise=1.0):
        bpy.ops.object.effector_add(type="TURBULENCE", location=at)
        field = bpy.context.object.field
        field.strength, field.size, field.noise = strength, size, noise
        return field

    def step(self, frame):
        """Advance to `frame`; density, flame and heat as [z, y, x] arrays."""
        bpy.context.scene.frame_set(frame)
        deps = bpy.context.evaluated_depsgraph_get()
        s = self.domain.evaluated_get(deps).modifiers["fluid"].domain_settings
        n = np.empty(len(s.density_grid), np.float32)
        s.density_grid.foreach_get(n) if hasattr(s.density_grid, "foreach_get") else n.__setitem__(slice(None), s.density_grid[:])
        flame = np.array(s.flame_grid[:], np.float32) if len(s.flame_grid) else np.zeros_like(n)
        dims = list(s.domain_resolution)
        cells = dims[0] * dims[1] * dims[2]
        if n.size != cells:  # noise upres
            k = round((n.size / cells) ** (1 / 3))
            dims = [v * k for v in dims]
        shape = (dims[2], dims[1], dims[0])
        return n.reshape(shape), flame.reshape(shape) if flame.size == n.size else np.zeros(shape, np.float32)


def shade(density, flame, absorb=18.0, heat_gain=6.0, fade_bottom=True, floor=0.0, soot=1.0, voxel=None):
    """Project along +Y (the viewer is at -Y). Returns the two RGBA images, y up."""
    voxel = voxel or 1.0 / density.shape[2]
    density = np.clip(density - floor, 0, None) * soot
    tau = density * absorb * voxel
    fire = np.clip(flame, 0, None) * absorb * 0.9 * voxel
    total = tau + fire * 0.6

    def transmit(axis, reverse):
        """How much light reaches each voxel coming along `axis`, with cheap multiple scattering."""
        t = np.flip(total, axis) if reverse else total
        before = np.cumsum(t, axis) - t * 0.5
        lit = 0.72 * np.exp(-before * 1.0) + 0.28 * np.exp(-before * 0.22)
        return np.flip(lit, axis) if reverse else lit

    front = np.cumsum(total, 1) - total
    weight = np.exp(-front) * (1 - np.exp(-total))
    alpha = weight.sum(1)
    safe = np.maximum(alpha, 1e-4)
    mean = lambda v: (weight * v).sum(1) / safe
    # Light from +X travels toward -X, so it is attenuated from the high end.
    right, left = mean(transmit(2, True)), mean(transmit(2, False))
    top, bottom = mean(transmit(0, True)), mean(transmit(0, False))
    front_lit = mean(transmit(1, False))
    # Heat follows how much burning gas the eye looks through, dimmed by smoke in
    # front: thin edges stay red, only deep cores reach white.
    burning = (np.exp(-np.cumsum(tau, 1)) * np.clip(flame, 0, 1.5)).sum(1) * voxel
    heat = 1 - np.exp(-burning * heat_gain)
    y = np.linspace(0, 1, density.shape[1], dtype=np.float32)[None, :, None]
    depth = mean(np.broadcast_to(y, density.shape))
    h, w = alpha.shape
    u, v = (np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h
    soft = lambda d: np.clip(d / 0.1, 0, 1) ** 2 * (3 - 2 * np.clip(d / 0.1, 0, 1))
    edge = soft(np.minimum(u, 1 - u))[None, :] * soft(1 - v)[:, None] * (soft(v)[:, None] if fade_bottom else 1)
    return np.stack([right, top, left, bottom], -1), np.stack([alpha * edge, heat, front_lit, depth], -1)


def resize(img, size):
    """Area/bilinear resample of a float image to size x size, keeping aspect by padding x."""
    h, w = img.shape[:2]
    if h != w:
        side = max(h, w)
        pad = np.zeros((side, side, img.shape[2]), img.dtype)
        pad[(side - h) // 2 * 0 : h, (side - w) // 2 : (side - w) // 2 + w] = img
        img = pad
    n = img.shape[0]
    x = (np.arange(size) + 0.5) * n / size - 0.5
    i = np.clip(np.floor(x).astype(int), 0, n - 1)
    j = np.clip(i + 1, 0, n - 1)
    f = np.clip(x - i, 0, 1).astype(np.float32)
    rows = img[i] * (1 - f)[:, None, None] + img[j] * f[:, None, None]
    return rows[:, i] * (1 - f)[None, :, None] + rows[:, j] * f[None, :, None]


def sheet(frames, cols):
    """Frames (y up) into one image, first frame top left; returned y up for Blender."""
    rows = math.ceil(len(frames) / cols)
    size = frames[0].shape[0]
    out = np.zeros((rows * size, cols * size, 4), np.float32)
    for k, frame in enumerate(frames):
        r, c = rows - 1 - k // cols, k % cols
        out[r * size : (r + 1) * size, c * size : (c + 1) * size] = frame
    return out


def save(path, rgba):
    h, w = rgba.shape[:2]
    image = bpy.data.images.new("out", w, h, alpha=True, float_buffer=False)
    image.alpha_mode = "CHANNEL_PACKED"
    image.colorspace_settings.is_data = True
    image.pixels.foreach_set(np.clip(rgba, 0, 1).astype(np.float32).ravel())
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()


FIRE = np.array([[0.00, 0.0, 0.0, 0.0], [0.2, 0.28, 0.02, 0.005], [0.45, 1.1, 0.16, 0.015], [0.7, 2.1, 0.62, 0.06], [0.88, 2.9, 1.5, 0.28], [1.0, 3.6, 2.7, 1.1]])


def preview(light, body, sun=(0.75, 0.65), smoke=(0.30, 0.27, 0.26), sky=(0.42, 0.55, 0.72)):
    """Roughly what the game shader shows (for review only)."""
    right, top, left, bottom = np.moveaxis(light, -1, 0)
    alpha, heat, front, _ = np.moveaxis(body, -1, 0)
    key = right * sun[0] + top * sun[1]
    lit = key[..., None] * np.array([1.5, 1.2, 0.85]) + (top * 0.5 + front * 0.35 + 0.1)[..., None] * np.array([0.4, 0.5, 0.65])
    glow = np.stack([np.interp(heat, FIRE[:, 0], FIRE[:, c]) for c in (1, 2, 3)], -1)
    color = lit * np.array(smoke) * 1.6 + glow
    out = np.array(sky) ** 2.2 * (1 - alpha[..., None]) + color * alpha[..., None]
    out = (out * (2.51 * out + 0.03)) / (out * (2.43 * out + 0.59) + 0.14)
    return np.concatenate([np.clip(out, 0, 1) ** (1 / 2.2), np.ones_like(alpha)[..., None]], -1)
