/**
 * Pure locomotion blend-space math for the hero AnimGraph (#10).
 *
 * Gait clips are phase-synced: one shared normalized phase drives walk, jog
 * and sprint together, advanced by the actual ground speed over the blended
 * stride length. Feet then plant at the speed the body really moves, so the
 * hero doesn't slide at any speed between the anchors.
 */

export type GaitId = 'walk' | 'jog' | 'sprint';

export interface GaitClip {
  id: GaitId;
  /** Game speed (m/s) at which this clip has full weight. */
  anchor: number;
  /** Clip length in seconds (one full gait cycle: two steps). */
  duration: number;
  /** Ground speed of the clip at timeScale 1, measured from the stance foot. */
  nativeSpeed: number;
}

export interface GaitWeights {
  idle: number;
  walk: number;
  jog: number;
  sprint: number;
}

/** Below this fraction of the walk anchor the idle pose takes over. */
export const IDLE_BLEND_FRACTION = 0.45;

/**
 * Weights for idle/walk/jog/sprint at `speed`. Piecewise linear between the
 * gait anchors (clamped beyond them) and an idle cross-blend at low speed.
 * Always sums to 1.
 */
export function gaitWeights(speed: number, clips: readonly GaitClip[], out: GaitWeights): GaitWeights {
  out.idle = 0;
  out.walk = 0;
  out.jog = 0;
  out.sprint = 0;
  const s = Math.max(0, speed);
  const sorted = clips;
  const first = sorted[0];
  const idleEdge = first.anchor * IDLE_BLEND_FRACTION;
  const moving = Math.min(1, s / Math.max(0.0001, idleEdge));
  out.idle = 1 - moving;
  if (moving <= 0) return out;
  if (s <= first.anchor) {
    out[first.id] = moving;
    return out;
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (s <= b.anchor) {
      const t = (s - a.anchor) / Math.max(0.0001, b.anchor - a.anchor);
      out[a.id] = moving * (1 - t);
      out[b.id] = moving * t;
      return out;
    }
  }
  out[sorted[sorted.length - 1].id] = moving;
  return out;
}

/** Stride length (m per full cycle) of one clip. */
export function strideLength(clip: GaitClip): number {
  return clip.nativeSpeed * clip.duration;
}

/**
 * Advance the shared gait phase (0..1) at `speed`. The cycle rate is the
 * ground speed over the weight-blended stride length, clamped to a sane
 * playback range so very slow shuffles don't freeze mid-step.
 */
export function advanceGaitPhase(
  phase: number,
  speed: number,
  dt: number,
  weights: GaitWeights,
  clips: readonly GaitClip[],
  minRate = 0.35,
): number {
  let stride = 0;
  let total = 0;
  let duration = 0;
  for (const clip of clips) {
    const w = weights[clip.id];
    stride += w * strideLength(clip);
    duration += w * clip.duration;
    total += w;
  }
  if (total <= 0.0001) return phase;
  stride /= total;
  duration /= total;
  const rate = Math.max(minRate / Math.max(0.0001, duration), speed / Math.max(0.0001, stride));
  const next = phase + rate * dt;
  return next - Math.floor(next);
}

/** Playback rate (vs authored) each clip effectively runs at for this speed. */
export function effectiveTimeScale(speed: number, clip: GaitClip): number {
  return speed / Math.max(0.0001, clip.nativeSpeed);
}

/**
 * Native ground speed from sampled stance-foot positions. `z` is the foot's
 * forward coordinate in character space and `y` its height, sampled every
 * `dt` seconds over one cycle. While a foot is planted it moves backward at
 * exactly the speed the body travels.
 */
export function measureNativeSpeed(feet: ReadonlyArray<{ y: Float32Array; z: Float32Array }>, dt: number): number {
  const speeds: number[] = [];
  for (const foot of feet) {
    let minY = Infinity;
    for (let i = 0; i < foot.y.length; i++) minY = Math.min(minY, foot.y[i]);
    const n = foot.z.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (foot.y[i] > minY + 0.035 || foot.y[j] > minY + 0.035) continue;
      const v = -(foot.z[j] - foot.z[i]) / dt;
      if (v > 0) speeds.push(v);
    }
  }
  if (speeds.length === 0) return 0;
  speeds.sort((a, b) => a - b);
  return speeds[Math.floor(speeds.length / 2)];
}
