import { damp } from '../../visuals/characters/ProceduralKit';

/**
 * What floats on the sea by the pier (#175). Pure: the pose comes from the
 * heights of the water at a few places under the hull, followed like something
 * heavy, held near its mooring by the rope.
 */

/** The water's height at (x, z) at time `t` of the shared clock. */
export type WaterAt = (x: number, z: number, t: number) => number;

/** A hull of `shore.py`: along x, its waterline at 0. */
export interface Hull {
  halfLength: number;
  halfBeam: number;
  /** Top of the planks amidships, above the waterline. */
  gunwale: number;
  /** Where feet stand: the tops of the thwarts. */
  floor: number;
  /** How fast it follows the water (1/s): the heavier, the lower. */
  rate: number;
  /** How far under the mean of the water its waterline rides, m. */
  sink: number;
}

export const ROWBOAT: Hull = { halfLength: 1.85, halfBeam: 0.675, gunwale: 0.396, floor: 0.255, rate: 6, sink: 0.07 };
export const SAILBOAT: Hull = { halfLength: 2.8, halfBeam: 0.95, gunwale: 0.55, floor: 0.345, rate: 3, sink: 0.14 };

/** `yaw` about y, then `pitch` (the bow up) about z, then `roll` about x. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}

export interface Mooring {
  x: number;
  z: number;
  yaw: number;
  /** How far the rope lets it go, m. */
  rope: number;
}

/** Stations along the hull, in half-lengths; at each the water is read on both sides and the keel. */
const STATIONS = [-0.8, -0.4, 0, 0.4, 0.8] as const;
/** The least planking kept dry, m. */
const DRY = 0.08;
const _h = new Float64Array(STATIONS.length * 3);

/** Half the width of the hull `q` half-lengths from the middle (+ is the bow). */
export function halfWidth(hull: Hull, q: number): number {
  const a = Math.min(1, Math.abs(q));
  return hull.halfBeam * (1 - a ** (q > 0 ? 2.6 : 4)) ** 0.8;
}

const clamp = (v: number, most: number): number => Math.min(most, Math.max(-most, v));

/** Reads the water under a hull lying at (x, z, yaw) into `_h`: port (−z), keel, starboard (+z). */
function sound(hull: Hull, x: number, z: number, yaw: number, t: number, water: WaterAt): void {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let i = 0; i < STATIONS.length; i++) {
    const lx = STATIONS[i] * hull.halfLength;
    const w = halfWidth(hull, STATIONS[i]);
    for (let j = 0; j < 3; j++) {
      const lz = (j - 1) * w;
      _h[i * 3 + j] = water(x + lx * c + lz * s, z - lx * s + lz * c, t);
    }
  }
}

/**
 * One step. The water is read `1 / rate` ahead, which makes up for the lag of
 * the weight; whatever lag is left may never let the water over the planks.
 * `dt` ≤ 0 sets the hull straight down on the water.
 */
export function floatStep(pose: Pose, hull: Hull, mooring: Mooring, water: WaterAt, t: number, dt: number): Pose {
  const snap = !(dt > 0);
  sound(hull, pose.x, pose.z, pose.yaw, snap ? t : t + 1 / hull.rate, water);
  let mean = 0;
  let along = 0;
  let reach = 0;
  let across = 0;
  let wide = 0;
  let twist = 0;
  for (let i = 0; i < STATIONS.length; i++) {
    const lx = STATIONS[i] * hull.halfLength;
    const w = halfWidth(hull, STATIONS[i]);
    const row = (_h[i * 3] + _h[i * 3 + 1] + _h[i * 3 + 2]) / 3;
    mean += row / STATIONS.length;
    along += row * lx;
    reach += lx * lx;
    across += (_h[i * 3 + 2] - _h[i * 3]) * w;
    wide += 2 * w * w;
    twist += (_h[i * 3 + 2] - _h[i * 3]) * Math.sign(STATIONS[i]);
  }
  const bowUp = along / reach;
  const sideUp = across / wide;
  const k = (rate: number, from: number, to: number): number => (snap ? to : damp(from, to, rate, dt));
  pose.pitch = k(hull.rate, pose.pitch, Math.atan(bowUp));
  pose.roll = k(hull.rate, pose.roll, -Math.atan(sideUp));
  // It slides off the face of a wave and swings as bow and stern are pushed apart, as far as the rope gives.
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const gx = bowUp * c + sideUp * s;
  const gz = -bowUp * s + sideUp * c;
  const slack = hull.rate * 0.25;
  pose.x = k(slack, pose.x, mooring.x + clamp(-gx * 2.5, mooring.rope));
  pose.z = k(slack, pose.z, mooring.z + clamp(-gz * 2.5, mooring.rope));
  pose.yaw = k(slack, pose.yaw, mooring.yaw + 0.05 * Math.sin(t * 0.23 + mooring.x) + clamp(twist * 0.35, 0.14));
  pose.y = k(hull.rate, pose.y, mean - hull.sink);
  // Buoyancy has the last word.
  sound(hull, pose.x, pose.z, pose.yaw, t, water);
  const tp = Math.tan(pose.pitch);
  const tr = Math.tan(pose.roll);
  for (let i = 0; i < STATIONS.length; i++) {
    const lx = STATIONS[i] * hull.halfLength;
    const w = halfWidth(hull, STATIONS[i]);
    for (let j = 0; j < 3; j++) pose.y = Math.max(pose.y, _h[i * 3 + j] + DRY - hull.gunwale - tp * lx + tr * (j - 1) * w);
  }
  return pose;
}

/** A point on the floor of a boat, in the boat's own x and z. */
export interface Spot {
  x: number;
  z: number;
}

const _spot: Spot = { x: 0, z: 0 };

/** Where (x, z) lies on the floor, or null past the planks. The returned object is reused. */
export function onBoard(pose: Pose, hull: Hull, x: number, z: number): Spot | null {
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  const dx = x - pose.x;
  const dz = z - pose.z;
  _spot.x = dx * c - dz * s;
  _spot.z = dx * s + dz * c;
  const q = _spot.x / hull.halfLength;
  return Math.abs(q) < 0.94 && Math.abs(_spot.z) < halfWidth(hull, q) ? _spot : null;
}

/** Height of the floor at a spot. */
export function floorAt(pose: Pose, hull: Hull, spot: Spot): number {
  return pose.y + hull.floor + Math.tan(pose.pitch) * spot.x - Math.tan(pose.roll) * spot.z;
}

/** Takes feet that stood on the floor of `was` along to where that floor is in `now`. */
export function carry(was: Pose, now: Pose, hull: Hull, feet: { x: number; y: number; z: number }): boolean {
  const spot = onBoard(was, hull, feet.x, feet.z);
  if (!spot || Math.abs(feet.y - floorAt(was, hull, spot)) > 0.2) return false;
  const c = Math.cos(now.yaw);
  const s = Math.sin(now.yaw);
  feet.x = now.x + spot.x * c + spot.z * s;
  feet.z = now.z - spot.x * s + spot.z * c;
  feet.y = floorAt(now, hull, spot);
  return true;
}
