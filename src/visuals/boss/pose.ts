/**
 * What a pose of the Warden is (#152): not joint angles but where things are.
 * Metres and radians in its own space: +y up, +z ahead of it, +x its left.
 * Every channel is a plain number, so poses blend, and a blend of two good
 * poses is a good pose; the rig then finds the joints (`WardenRig`). Pure.
 */
export const CHANNELS = {
  /** The pelvis, from its height at rest; then its turn: pitch (+ forward), yaw (+ to its left), roll. */
  hip: 3,
  hipTurn: 3,
  /** The spine as a whole against the hips, and the head against the chest. */
  chest: 3,
  head: 3,
  jaw: 1,
  /** Shoulders: up, forward. */
  shoulderR: 2,
  shoulderL: 2,
  /** The sword hand, where the blade points and where its edge looks. */
  handR: 3,
  blade: 3,
  edge: 3,
  elbowR: 3,
  /** The claw: where, where its fingers point, where its palm looks. */
  handL: 3,
  fingers: 3,
  palm: 3,
  elbowL: 3,
  /** 1: the claw holds the sword's grip as well. */
  grip: 1,
  curl: 1,
  /** Feet: x, lift, z, yaw, pitch (+ toes down). */
  footR: 5,
  footL: 5,
  /** The fire in it. */
  fury: 1,
} as const;

export type Channel = keyof typeof CHANNELS;
export type PoseSpec = { [K in Channel]?: readonly number[] | number };

export const AT = {} as Record<Channel, number>;
let size = 0;
for (const name of Object.keys(CHANNELS) as Channel[]) {
  AT[name] = size;
  size += CHANNELS[name];
}
export const POSE_SIZE = size;
export type Pose = Float32Array;

export function pose(spec: PoseSpec, over?: Pose): Pose {
  const out = over ? Float32Array.from(over) : new Float32Array(POSE_SIZE);
  for (const name of Object.keys(spec) as Channel[]) {
    const v = spec[name]!;
    if (typeof v === 'number') out[AT[name]] = v;
    else for (let i = 0; i < CHANNELS[name]; i++) out[AT[name] + i] = v[i];
  }
  return out;
}

export interface Key {
  t: number;
  pose: Pose;
}

/** A move: poses at their times, the seconds its blow lands at, where it may be left. */
export interface Move {
  keys: Key[];
  length: number;
  /** When the blow lands (s), for moves that strike. */
  hit: number;
  /** The blade is dangerous (and trails) between these. */
  cut?: readonly [number, number];
}

/**
 * The pose at a time: smooth through every key, and never past one, so a hold
 * is still and a blow doesn't wobble (monotone cubic, channel by channel).
 */
export function samplePose(keys: readonly Key[], t: number, out: Pose): Pose {
  const n = keys.length;
  if (t <= keys[0].t || n === 1) {
    out.set(keys[0].pose);
    return out;
  }
  if (t >= keys[n - 1].t) {
    out.set(keys[n - 1].pose);
    return out;
  }
  let i = 0;
  while (t >= keys[i + 1].t) i++;
  const [a, b] = [keys[i], keys[i + 1]];
  const p = i > 0 ? keys[i - 1] : null;
  const q = i + 2 < n ? keys[i + 2] : null;
  const h = b.t - a.t;
  const u = (t - a.t) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = 3 * u2 - 2 * u3;
  const h11 = u3 - u2;
  for (let c = 0; c < POSE_SIZE; c++) {
    const d = (b.pose[c] - a.pose[c]) / h;
    const before = p ? (a.pose[c] - p.pose[c]) / (a.t - p.t) : 0;
    const after = q ? (q.pose[c] - b.pose[c]) / (q.t - b.t) : 0;
    out[c] = h00 * a.pose[c] + h10 * h * slope(before, d) + h01 * b.pose[c] + h11 * h * slope(d, after);
  }
  return out;
}

/** The tangent between two slopes: none at a turning point, their harmonic mean on the way. */
function slope(a: number, b: number): number {
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
}
