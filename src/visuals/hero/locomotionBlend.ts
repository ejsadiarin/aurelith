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
 * Weights for idle/walk/jog/sprint at `speed`. Eased between the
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
      // Eased: a runner passes all three gaits in 0.3 s, and a straight ramp's corners at the anchors jerk the elbows.
      const x = (s - a.anchor) / Math.max(0.0001, b.anchor - a.anchor);
      const t = x * x * (3 - 2 * x);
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
  const next = phase + gaitRate(speed, stride / total, duration / total, minRate) * dt;
  return next - Math.floor(next);
}

/** Gait cycles per second at `speed` for a blended stride (m) and clip length (s). */
export function gaitRate(speed: number, stride: number, duration: number, minRate = 0.35): number {
  return Math.max(minRate / Math.max(0.0001, duration), speed / Math.max(0.0001, stride));
}

/* ------------------------------------------------------------------ */
/* Directions (#48, #76)                                                */
/* ------------------------------------------------------------------ */

/**
 * Nodes of the direction blend, 45° apart. The forward family strides with the
 * hips turned into the travel, the backward one with the hips turned away;
 * a pure strafe (`L`/`LB`, `R`/`RB`) has a clip in both.
 */
export const GAIT_DIRECTIONS = ['F', 'FL', 'L', 'FR', 'R', 'B', 'BL', 'LB', 'BR', 'RB'] as const;
export type GaitDirection = (typeof GAIT_DIRECTIONS)[number];

const NODE_YAW: Record<GaitDirection, number> = { F: 0, FL: 45, L: 90, FR: -45, R: -90, B: 180, BL: 135, LB: 90, BR: -135, RB: -90 };

/** Unit travel vectors in hero space (x = left, z = forward), GAIT_DIRECTIONS order. */
export const DIRECTION_VECTORS: ReadonlyArray<readonly [number, number]> = GAIT_DIRECTIONS.map((id) => [Math.sin((NODE_YAW[id] * Math.PI) / 180), Math.cos((NODE_YAW[id] * Math.PI) / 180)]);

const QUARTER = Math.PI / 2;
/** How far past the side one footing is kept before the hips swap over. */
export const FOOTING_MARGIN = (22 * Math.PI) / 180;

/** Whether travel at `angle` (rad from the facing) is stridden backwards, keeping the current footing near the side. */
export function backwardFooting(angle: number, backward: boolean): boolean {
  const side = Math.abs(angle);
  return backward ? side > QUARTER - FOOTING_MARGIN : side > QUARTER + FOOTING_MARGIN;
}

/**
 * Weights of the directional clips for travel at `angle` (rad, −π…π, + = left)
 * in one footing; the two neighbours share it, always summing to 1. Returns
 * the angle past the family's last clip, for the hips to make up.
 */
export function directionWeights(angle: number, backward: boolean, out: Float32Array): number {
  out.fill(0);
  // Angle from the family's own axis, + = toward the hero's left for F, toward the right for B.
  const own = backward ? (angle >= 0 ? angle - Math.PI : angle + Math.PI) : angle;
  const held = Math.max(-QUARTER, Math.min(QUARTER, own));
  const steps = Math.abs(held) / (QUARTER / 2);
  const i = Math.min(1, Math.floor(steps));
  const t = steps - i;
  const base = backward ? 5 : 0;
  const branch = (backward ? held < 0 : held >= 0) ? base + 1 : base + 3;
  out[i === 0 ? base : branch] += 1 - t;
  out[i === 0 ? branch : branch + 1] += t;
  return own - held;
}

/**
 * Phase at which each foot lands (stance begins): the first planted sample
 * after a lifted one. `along` is the foot's coordinate along the travel.
 */
export function contactPhase(y: Float32Array, band = 0.035): number {
  let min = Infinity;
  for (let i = 0; i < y.length; i++) min = Math.min(min, y[i]);
  const low = (i: number): boolean => y[(i + y.length) % y.length] <= min + band;
  let best = 0;
  let longest = 0;
  for (let i = 0; i < y.length; i++) {
    if (!low(i) || low(i - 1)) continue;
    let n = 0;
    while (n < y.length && low(i + n)) n++;
    if (n > longest) {
      longest = n;
      best = i;
    }
  }
  return best / y.length;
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
