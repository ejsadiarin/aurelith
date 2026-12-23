"""The lens: bloom, light shafts, tone curve, grade. Same steps as the game's PostFx."""
import numpy as np
from PIL import Image, ImageFilter


def blur(a, r):
    """Wide, cheap blur: shrink, box three times, grow."""
    h, w = a.shape[:2]
    k = max(1, int(r / 4))
    small = a[: h // k * k, : w // k * k].reshape(h // k, k, w // k, k, -1).mean((1, 3))
    rad = max(1, int(round(r / k)))
    for _ in range(3):
        for ax in (0, 1):
            p = np.pad(small, [(rad + 1, rad) if i == ax else (0, 0) for i in range(3)], mode="edge")
            c = np.cumsum(p, axis=ax)
            n = small.shape[ax]
            hi = np.take(c, np.arange(2 * rad + 1, 2 * rad + 1 + n), axis=ax)
            lo = np.take(c, np.arange(0, n), axis=ax)
            small = (hi - lo) / (2 * rad + 1)
    chans = [np.asarray(Image.fromarray(small[..., i].astype(np.float32), "F").resize((w, h), Image.BICUBIC)) for i in range(small.shape[2])]
    return np.stack(chans, -1)


def shafts(bright, sun, length=0.55, steps=48):
    """Light smeared away from the sun."""
    h, w = bright.shape[:2]
    k = 3
    s = np.asarray(Image.fromarray(np.uint8(np.clip(bright, 0, 1) * 255)).resize((w // k, h // k), Image.BILINEAR)).astype(np.float32) / 255
    hh, ww = s.shape[:2]
    y, x = np.mgrid[0:hh, 0:ww].astype(np.float32)
    sx, sy = sun[0] * ww, sun[1] * hh
    out = np.zeros_like(s)
    total = 0
    for i in range(steps):
        t = i / steps * length
        px = np.clip(x + (sx - x) * t, 0, ww - 1).astype(np.int32)
        py = np.clip(y + (sy - y) * t, 0, hh - 1).astype(np.int32)
        f = (1 - i / steps) ** 1.5
        out += s[py, px] * f
        total += f
    out /= total
    return np.stack([np.asarray(Image.fromarray(out[..., c], "F").resize((w, h), Image.BICUBIC)) for c in range(3)], -1)


def finish(px, path, sun=(0.5, 0.2, False), exposure=1.0, bloom=0.32, threshold=0.85, rays=0.0, rays_from=0.75, contrast=0.12, saturation=1.1, lift=(0.0, 0.0, 0.0), gain=(1.0, 1.0, 1.0), vignette=0.16, sharpen=0.35):
    px = np.nan_to_num(np.clip(px, 0, 60)) * exposure
    h, w = px.shape[:2]
    lum = px @ np.array([0.299, 0.587, 0.114], np.float32)
    hot = px * np.clip((lum - threshold) / 0.6, 0, 1)[..., None]
    hot = np.minimum(hot, 4)
    glow = blur(hot, w * 0.006) * 0.5 + blur(hot, w * 0.022) * 0.32 + blur(hot, w * 0.07) * 0.28
    px = px + glow * bloom
    if rays > 0 and sun[2]:
        src = np.clip(lum - rays_from, 0, 1)[..., None] * np.minimum(px, 1.5)
        px = px + shafts(src, sun) * rays
    # Filmic shoulder only: colours stay clean up to 0.75, then roll off.
    a = 0.75
    over = np.maximum(px - a, 0)
    px = np.where(px > a, a + (1 - a) * (1 - np.exp(-over / (1 - a) * 0.8)), px)
    s = np.where(px <= 0.0031308, px * 12.92, 1.055 * np.maximum(px, 1e-6) ** (1 / 2.4) - 0.055)
    s = s * np.array(gain, np.float32) + np.array(lift, np.float32) * (1 - s)
    s = s + (s * s * (3 - 2 * np.clip(s, 0, 1)) - s) * contrast * 2
    g = (s @ np.array([0.299, 0.587, 0.114], np.float32))[..., None]
    s = g + (s - g) * saturation
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.hypot((x / w - 0.5) * 1.05, (y / h - 0.5))[..., None]
    s = s * (1 - vignette * np.clip((r - 0.32) / 0.4, 0, 1) ** 2)
    rng = np.random.default_rng(1)
    s = s + (rng.random((h, w, 1), np.float32) - 0.5) / 255
    im = Image.fromarray(np.uint8(np.clip(s, 0, 1) * 255 + 0.5))
    if sharpen:
        im = im.filter(ImageFilter.UnsharpMask(1.2, int(sharpen * 100), 2))
    im.save(path + ".jpg", quality=93, subsampling=0)
