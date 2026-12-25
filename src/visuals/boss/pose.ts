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
  /** A sword that goes back into its scabbard: how much it is held there (0–1), and how deep it is (0–1). */
  sheathe: 1,
  depth: 1,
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
  /** 0: every key is a stop where the motion turns round; 1: it swings through. */
  flow?: number;
  /** How far apart hips, back, head and claw go (times `LAG`). */
  loose?: number;
  /** Where it strains: [seconds, 0–1], in order. */
  strain?: ReadonlyArray<readonly [number, number]>;
  /** Metres it has gone forward by a time: [seconds, metres], in order. Whoever moves the body goes by it. */
  travel?: ReadonlyArray<readonly [number, number]>;
  /** Turned round itself by a time: [seconds, rad to its left]. A look only; it ends where it began. */
  turn?: ReadonlyArray<readonly [number, number]>;
}

/** Along a track of [seconds, value] (a move's `travel` or `turn`), easing from one to the next; 0 without one. */
export function trackAt(s: ReadonlyArray<readonly [number, number]> | undefined, t: number): number {
  if (!s || t <= s[0][0]) return 0;
  let i = 0;
  while (i < s.length - 1 && t >= s[i + 1][0]) i++;
  if (i === s.length - 1) return s[i][1];
  const u = (t - s[i][0]) / (s[i + 1][0] - s[i][0]);
  return s[i][1] + (s[i + 1][1] - s[i][1]) * u * u * (3 - 2 * u);
}

/**
 * Seconds each part comes after the sword hand: the hips begin, the back
 * follows, head and claw arrive last. The sword itself keeps its time.
 */
const LAG: Partial<Record<Channel, number>> = {
  hip: -0.07, hipTurn: -0.06, chest: -0.025, shoulderR: -0.02, shoulderL: 0.03, head: 0.055, jaw: 0.02, handL: 0.075, fingers: 0.1, palm: 0.1, elbowL: 0.06, curl: 0.11,
};
/** Runs of channels that share a time. */
const PARTS: ReadonlyArray<readonly [from: number, to: number, lag: number]> = (Object.keys(CHANNELS) as Channel[]).map((name) => [AT[name], AT[name] + CHANNELS[name], LAG[name] ?? 0] as const);

/** A move as it is performed: its parts one after another, not all in one instant. */
export function performMove(move: Move, t: number, out: Pose): Pose {
  const loose = move.loose ?? 1;
  for (const [from, to, lag] of PARTS) samplePose(move.keys, t - lag * loose, out, from, to, move.flow ?? 0);
  // Swinging through a key never puts a foot into the floor.
  if (out[AT.footR + 1] < 0) out[AT.footR + 1] = 0;
  if (out[AT.footL + 1] < 0) out[AT.footL + 1] = 0;
  return out;
}

/** How hard it strains at a time (0–1). */
export function strainAt(move: Move, t: number): number {
  const s = move.strain;
  if (!s) return 0.25;
  let i = 0;
  while (i < s.length - 1 && t >= s[i + 1][0]) i++;
  if (i === s.length - 1 || t < s[0][0]) return s[i][1];
  const u = (t - s[i][0]) / (s[i + 1][0] - s[i][0]);
  return s[i][1] + (s[i + 1][1] - s[i][1]) * u * u * (3 - 2 * u);
}

/** What never stops in something this large: breath, weight going from foot to foot, and the shake of a load. */
export function live(out: Pose, time: number, strain: number, size = 1): Pose {
  const breath = Math.sin(time * 1.5);
  const late = Math.sin(time * 1.5 - 0.8);
  const sway = Math.sin(time * 0.62);
  const shake = strain * strain * (Math.sin(time * 41) * 0.6 + Math.sin(time * 57.3 + 1.3) * 0.4);
  out[AT.chest] -= 0.035 * breath * (1 + strain * 0.5) - 0.007 * shake;
  out[AT.chest + 2] += 0.018 * sway;
  out[AT.hip] += 0.06 * sway * size;
  out[AT.hip + 1] += 0.035 * breath * size;
  out[AT.shoulderR] += 0.05 * late;
  out[AT.shoulderL] += 0.06 * late + 0.012 * shake;
  out[AT.head] += 0.035 * late + 0.006 * shake;
  out[AT.head + 1] += 0.03 * Math.sin(time * 0.47 + 1);
  out[AT.handL + 1] += 0.07 * late * (1 - strain) * size;
  out[AT.curl] += 0.05 * Math.sin(time * 0.9);
  out[AT.handR + 1] += 0.022 * shake * size;
  out[AT.jaw] += 0.04 * (1 + late);
  return out;
}

/**
 * The pose at a time: smooth through every key, and never past one, so a hold
 * is still and a blow doesn't wobble (monotone cubic, channel by channel).
 */
export function samplePose(keys: readonly Key[], t: number, out: Pose, from = 0, to = POSE_SIZE, flow = 0): Pose {
  const n = keys.length;
  if (t <= keys[0].t || n === 1 || t >= keys[n - 1].t) {
    const end = t <= keys[0].t ? keys[0].pose : keys[n - 1].pose;
    for (let c = from; c < to; c++) out[c] = end[c];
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
  for (let c = from; c < to; c++) {
    const d = (b.pose[c] - a.pose[c]) / h;
    const before = p ? (a.pose[c] - p.pose[c]) / (a.t - p.t) : 0;
    const after = q ? (q.pose[c] - b.pose[c]) / (q.t - b.t) : 0;
    out[c] = h00 * a.pose[c] + h10 * h * slope(before, d, flow, p !== null) + h01 * b.pose[c] + h11 * h * slope(d, after, flow, q !== null);
  }
  return out;
}

/** The tangent between two slopes: none at a turning point, their harmonic mean on the way; with `flow`, their plain mean, which swings through. */
function slope(a: number, b: number, flow: number, inner: boolean): number {
  const still = a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  return inner && flow > 0 ? still + ((a + b) / 2 - still) * flow : still;
}
