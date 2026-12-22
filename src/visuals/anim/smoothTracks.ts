/**
 * Smooth clip sampling (#76). glTF clips are keyed at 30 fps and three.js
 * joins rotation keys with straight slerps, so every joint changes speed in a
 * step at each key: at 60 fps and up that reads as a faint 30 fps flutter.
 * This samples the same keys along a cubic (non-uniform Catmull–Rom) instead.
 */
import * as THREE from 'three';

class CubicInterpolant extends THREE.Interpolant {
  constructor(
    times: ArrayLike<number>,
    values: ArrayLike<number>,
    size: number,
    result: ArrayLike<number> | null | undefined,
    private readonly loops: boolean,
  ) {
    super(times as Float32Array, values as Float32Array, size, (result ?? new Float32Array(size)) as Float32Array);
  }

  /** Between keys i1 − 1 and i1. */
  interpolate_(i1: number, t0: number, t: number, t1: number): Float32Array {
    const out = this.resultBuffer as Float32Array;
    const values = this.sampleValues as Float32Array;
    const times = this.parameterPositions as Float32Array;
    const size = this.valueSize as number;
    const n = times.length;
    const i0 = i1 - 1;
    // Neighbours; a loop's last key repeats its first, so skip over it.
    let before = i0 - 1;
    let after = i1 + 1;
    const h = t1 - t0;
    let hb = 0;
    let ha = 0;
    if (before >= 0) hb = t0 - times[before];
    else if (this.loops && n > 2) {
      before = n - 2;
      hb = times[n - 1] - times[n - 2];
    }
    if (after < n) ha = times[after] - t1;
    else if (this.loops && n > 2) {
      after = 1;
      ha = times[1] - times[0];
    }
    const u = (t - t0) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    const w0 = 2 * u3 - 3 * u2 + 1;
    const w1 = -2 * u3 + 3 * u2;
    const m0 = (u3 - 2 * u2 + u) * h;
    const m1 = (u3 - u2) * h;
    const a = i0 * size;
    const b = i1 * size;
    const quat = size === 4;
    // Keep all four keys on one side of the 4-sphere.
    const sb = quat && dot(values, a, values, b) < 0 ? -1 : 1;
    const sp = quat && hb > 0 && dot(values, a, values, before * size) < 0 ? -1 : 1;
    const sn = quat && ha > 0 && dot(values, b, values, after * size) * sb < 0 ? -1 : 1;
    let length = 0;
    for (let c = 0; c < size; c++) {
      const p1 = values[a + c];
      const p2 = values[b + c] * sb;
      const slope = (p2 - p1) / h;
      const left = hb > 0 ? (p1 - values[before * size + c] * sp) / hb : slope;
      const right = ha > 0 ? (values[after * size + c] * sn - p2) / ha : slope;
      const d0 = hb > 0 ? (left * h + slope * hb) / (h + hb) : slope;
      const d1 = ha > 0 ? (right * h + slope * ha) / (h + ha) : slope;
      const v = w0 * p1 + w1 * p2 + m0 * d0 + m1 * d1;
      out[c] = v;
      length += v * v;
    }
    if (quat) {
      const k = 1 / Math.sqrt(length);
      for (let c = 0; c < 4; c++) out[c] *= k;
    }
    return out;
  }
}

function dot(a: Float32Array, ai: number, b: Float32Array, bi: number): number {
  return a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3];
}

type InterpolantFactory = (result?: ArrayLike<number> | null) => THREE.Interpolant;

/** Make every track of `clip` sample smoothly. `loops`: the last key repeats the first. */
export function smoothTracks(clip: THREE.AnimationClip, loops: boolean): THREE.AnimationClip {
  for (const track of clip.tracks) {
    if (track.times.length < 3) continue;
    (track as unknown as { createInterpolant: InterpolantFactory }).createInterpolant = (result) =>
      new CubicInterpolant(track.times, track.values, track.getValueSize(), result, loops);
  }
  return clip;
}
