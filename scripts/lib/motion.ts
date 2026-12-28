/**
 * Pose metrics for the motion probe (#76). Pure: samples in, numbers out.
 *
 * `jolt` is the headline number: how much a joint's angular velocity changes
 * from one frame to the next, in degrees per frame at 60 Hz. A smooth motion
 * accelerates over several frames; a pop, a bad blend or a skipped pose shows
 * up as one large jolt.
 */
import type { MotionSample } from '../../src/debug/MotionProbe';

export const BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'];
const FIRST_LEG = BONES.indexOf('thigh_l');
const POINT = { pelvis: 0, head: 1, handL: 2, handR: 3, ballL: 4, ballR: 5, tip: 6 } as const;

export interface CaseMetrics {
  frames: number;
  /** Largest per-joint angular velocity, degrees per 60 Hz frame. */
  spin: number;
  /** Largest change of a joint's angular velocity in the hips and upper body, degrees per frame² (outside strikes). */
  jolt: number;
  joltAt: string;
  /** The same for the legs. The CC0 jog plants its foot in one frame, so a clean jog already reads ~21 here. */
  legs: number;
  legsAt: string;
  /** Mean over frames of the worst joint's jolt. */
  joltMean: number;
  /** Frames whose worst hips/upper-body jolt is over POP. */
  pops: number;
  /** Largest jolt inside a strike (from 60 ms before release to the end of the active window). */
  strike: number;
  /** Largest one-frame change of head velocity, m/s. */
  head: number;
  /** Largest and mean planted toe-ball travel per stance, cm. */
  slide: number;
  slideMean: number;
  /** Furthest the toe balls get from each other, cm. */
  apart: number;
}

/** Degrees per frame per frame that read as a pop at 60 Hz. */
export const POP = 9;

type Vec = [number, number, number];

/** Rotation vector (degrees) of `b * a⁻¹`, shortest way round. */
export function rotationDelta(a: readonly number[], b: readonly number[], i: number): Vec {
  const ax = -a[i], ay = -a[i + 1], az = -a[i + 2], aw = a[i + 3];
  const bx = b[i], by = b[i + 1], bz = b[i + 2], bw = b[i + 3];
  let x = bw * ax + bx * aw + by * az - bz * ay;
  let y = bw * ay - bx * az + by * aw + bz * ax;
  let z = bw * az + bx * ay - by * ax + bz * aw;
  let w = bw * aw - bx * ax - by * ay - bz * az;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.hypot(x, y, z);
  if (s < 1e-9) return [0, 0, 0];
  const k = ((2 * Math.atan2(s, w)) / s) * (180 / Math.PI);
  return [x * k, y * k, z * k];
}

export const point = (s: MotionSample, name: keyof typeof POINT): Vec => {
  const i = POINT[name] * 3;
  return [s.p[i], s.p[i + 1], s.p[i + 2]];
};

const PLANTED = 0.03;

/** Planted toe-ball travel (m) of every stance of at least 3 frames. */
export function stanceSlides(samples: readonly MotionSample[]): number[] {
  const out: number[] = [];
  for (const side of [0, 1] as const) {
    let start = -1;
    let travel = 0;
    for (let i = 0; i <= samples.length; i++) {
      const planted = i < samples.length && samples[i].ball[side] < PLANTED;
      if (planted && start < 0) {
        start = i;
        travel = 0;
      } else if (planted) {
        const a = point(samples[i - 1], side === 0 ? 'ballL' : 'ballR');
        const b = point(samples[i], side === 0 ? 'ballL' : 'ballR');
        travel += Math.hypot(b[0] - a[0], b[2] - a[2]);
      } else if (start >= 0) {
        if (i - start >= 3) out.push(travel);
        start = -1;
      }
    }
  }
  return out;
}

/** Whether a sample is inside a strike, where a snap is the point. */
export function inStrike(s: MotionSample, windup: (id: string) => number): boolean {
  if (!s.action) return false;
  if (s.phase === 'active') return true;
  return s.phase === 'windup' && s.at > windup(s.action) - 0.06;
}

export function analyse(samples: readonly MotionSample[], windup: (id: string) => number = () => Infinity): CaseMetrics {
  let spin = 0;
  let jolt = 0;
  let strike = 0;
  let joltAt = '';
  let legs = 0;
  let legsAt = '';
  let sum = 0;
  let pops = 0;
  let head = 0;
  let n = 0;
  let last: Vec[] | null = null;
  let lastHead: Vec | null = null;
  for (let f = 1; f < samples.length; f++) {
    const a = samples[f - 1];
    const b = samples[f];
    const now: Vec[] = BONES.map((_, i) => rotationDelta(a.q, b.q, i * 4));
    for (const v of now) spin = Math.max(spin, Math.hypot(...v));
    if (last) {
      const worst = [0, 0];
      const bone = [0, 0];
      for (let i = 0; i < now.length; i++) {
        const d = Math.hypot(now[i][0] - last[i][0], now[i][1] - last[i][1], now[i][2] - last[i][2]);
        const part = i >= FIRST_LEG ? 1 : 0;
        if (d > worst[part]) {
          worst[part] = d;
          bone[part] = i;
        }
      }
      const at = (part: number): string => `${BONES[bone[part]]} f${f} ${b.state}${b.action ? `/${b.action}:${b.phase}` : ''}`;
      // The frame after a strike still carries its stop.
      if (inStrike(b, windup) || inStrike(a, windup)) strike = Math.max(strike, worst[0]);
      else {
        n++;
        sum += Math.max(worst[0], worst[1]);
        if (worst[0] > POP) pops++;
        if (worst[0] > jolt) {
          jolt = worst[0];
          joltAt = at(0);
        }
        if (worst[1] > legs) {
          legs = worst[1];
          legsAt = at(1);
        }
      }
    }
    last = now;
    const ha = point(a, 'head');
    const hb = point(b, 'head');
    const hv: Vec = [(hb[0] - ha[0]) * 60, (hb[1] - ha[1]) * 60, (hb[2] - ha[2]) * 60];
    if (lastHead) head = Math.max(head, Math.hypot(hv[0] - lastHead[0], hv[1] - lastHead[1], hv[2] - lastHead[2]));
    lastHead = hv;
  }
  const slides = stanceSlides(samples);
  return {
    frames: samples.length,
    spin,
    jolt,
    joltAt,
    legs,
    legsAt,
    joltMean: n ? sum / n : 0,
    pops,
    strike,
    head,
    slide: slides.length ? Math.max(...slides) * 100 : 0,
    apart: samples.reduce((far, s) => Math.max(far, Math.hypot(...point(s, 'ballL').map((v, i) => v - point(s, 'ballR')[i]))), 0) * 100,
    slideMean: slides.length ? (slides.reduce((x, y) => x + y, 0) / slides.length) * 100 : 0,
  };
}
