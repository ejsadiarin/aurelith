/**
 * Walkable bounds per zone (#18). The open world is walkable
 * for 2.6 km each way (#136), mountains on three sides, the sea on the fourth. Near the edge a
 * gentle push and the veil turn the player back instead of an invisible wall.
 * `WALK_BOUNDS` is live: `applyZoneBounds` swaps it when the zone changes.
 */

export interface WalkBounds {
  x: number;
  /** The west edge: the world reaches further west than east (#264). */
  xMin: number;
  zMin: number;
  zMax: number;
  /** Width of the soft band inside the hard edge where the push grows (0 = none). */
  soft: number;
}

export const ZONE_BOUNDS: Record<'valley' | 'training', WalkBounds> = {
  valley: { x: 1290, xMin: -2756, zMin: -1250, zMax: 1290, soft: 24 },
  training: { x: 71, xMin: -71, zMin: -75, zMax: 71, soft: 0 },
};

export const WALK_BOUNDS: WalkBounds = { ...ZONE_BOUNDS.valley };

export function applyZoneBounds(zone: 'valley' | 'training'): void {
  Object.assign(WALK_BOUNDS, ZONE_BOUNDS[zone]);
}

/** Inward push speed at the hard edge (m/s). */
const PUSH = 9;

function band(value: number, min: number, max: number, soft: number): number {
  if (soft <= 0) return 0;
  if (value > max - soft) return -Math.min(1, (value - (max - soft)) / soft);
  if (value < min + soft) return Math.min(1, (min + soft - value) / soft);
  return 0;
}

/**
 * Inward push velocity at (x, z): zero inside, growing smoothly through the
 * soft band. Writes out[0] = vx, out[1] = vz; returns the strength 0..1.
 */
export function boundaryPush(x: number, z: number, out: number[]): number {
  const b = WALK_BOUNDS;
  const px = band(x, b.xMin, b.x, b.soft);
  const pz = band(z, b.zMin, b.zMax, b.soft);
  const sx = px * px * (3 - 2 * Math.abs(px)) * Math.sign(px);
  const sz = pz * pz * (3 - 2 * Math.abs(pz)) * Math.sign(pz);
  out[0] = sx * PUSH;
  out[1] = sz * PUSH;
  return Math.max(Math.abs(px), Math.abs(pz));
}
