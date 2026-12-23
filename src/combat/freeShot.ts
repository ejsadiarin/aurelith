/**
 * #69: what a basic shot aimed at nothing in particular meets first. Pure:
 * Hollow are upright cylinders, the shot a straight 3D segment.
 */

/** Room around a body that still counts as a touch (the bolt's own size). */
const SHOT_PAD = 0.25;

/** Seconds a basic shot is in the air over `distance` m: a bolt gathers its way, an arrow is simply fast (#109). */
export function shotSeconds(kind: 'bolt' | 'arrow', distance: number): number {
  if (kind === 'arrow') return Math.min(0.28, Math.max(0.07, distance / 60));
  return 0.22 + Math.min(0.06, Math.max(0, distance * 0.0022));
}

export interface ShotBody {
  alive: boolean;
  pos: { x: number; y: number; z: number };
  radius: number;
  model: { height: number };
}

interface Vec {
  x: number;
  y: number;
  z: number;
}

/** The first body within `length` m of `from` along the unit vector `dir`, and how far. */
export function firstAlongShot<T extends ShotBody>(bodies: readonly T[], from: Vec, dir: Vec, length: number): { enemy: T; distance: number } | null {
  const flat = dir.x * dir.x + dir.z * dir.z;
  let best: { enemy: T; distance: number } | null = null;
  for (const body of bodies) {
    if (!body.alive) continue;
    const dx = body.pos.x - from.x;
    const dz = body.pos.z - from.z;
    const reach = body.radius + SHOT_PAD;
    // Closest approach to the body's axis, seen from above.
    const near = flat > 1e-6 ? Math.min(length, Math.max(0, (dx * dir.x + dz * dir.z) / flat)) : 0;
    const miss = Math.hypot(dx - dir.x * near, dz - dir.z * near);
    if (miss > reach) continue;
    const half = flat > 1e-6 ? Math.sqrt((reach * reach - miss * miss) / flat) : length;
    const enter = Math.max(0, near - half);
    const leave = Math.min(length, near + half);
    // Does the shot's height cross the body while it is inside the circle?
    const a = from.y + dir.y * enter;
    const b = from.y + dir.y * leave;
    if (Math.max(a, b) < body.pos.y - SHOT_PAD || Math.min(a, b) > body.pos.y + body.model.height + SHOT_PAD) continue;
    if (!best || enter < best.distance) best = { enemy: body, distance: enter };
  }
  return best;
}
