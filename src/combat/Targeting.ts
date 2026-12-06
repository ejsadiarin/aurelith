/**
 * Lock-on target choice (#15): pure functions over candidate positions.
 *
 * `pickLockTarget` prefers what the camera looks at: score = distance ×
 * (1 + 1.6 × angle off the view direction), within a 75° half-cone; with
 * nothing in the cone it falls back to the nearest candidate. `cycleLockTarget`
 * steps through candidates ordered by their bearing around the hero, so Tab
 * and the wheel sweep left-to-right across the screen.
 */
export interface LockCandidate {
  id: number;
  x: number;
  z: number;
}

export const LOCK_RANGE = 30;
/** A lock breaks beyond this distance. */
export const LOCK_BREAK = 36;
const HALF_CONE = (75 * Math.PI) / 180;

function angleOff(hero: { x: number; z: number }, view: { x: number; z: number }, c: LockCandidate): number {
  const dx = c.x - hero.x;
  const dz = c.z - hero.z;
  const len = Math.hypot(dx, dz) || 1;
  const vl = Math.hypot(view.x, view.z) || 1;
  const dot = (dx * view.x + dz * view.z) / (len * vl);
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

export function pickLockTarget(
  candidates: readonly LockCandidate[],
  hero: { x: number; z: number },
  view: { x: number; z: number },
  range = LOCK_RANGE,
): number | null {
  let best: number | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let nearest: number | null = null;
  let nearestDist = Number.POSITIVE_INFINITY;
  for (const c of candidates) {
    const dist = Math.hypot(c.x - hero.x, c.z - hero.z);
    if (dist > range) continue;
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = c.id;
    }
    const off = angleOff(hero, view, c);
    if (off > HALF_CONE) continue;
    const score = Math.max(dist, 1) * (1 + 1.6 * off);
    if (score < bestScore) {
      bestScore = score;
      best = c.id;
    }
  }
  return best ?? nearest;
}

/**
 * The next candidate after `current` by bearing (signed angle from the view
 * direction, left → right for dir = 1). Wraps around. Null when nothing else
 * is in range.
 */
export function cycleLockTarget(
  candidates: readonly LockCandidate[],
  hero: { x: number; z: number },
  view: { x: number; z: number },
  current: number | null,
  dir: 1 | -1 = 1,
  range = LOCK_RANGE,
): number | null {
  const inRange = candidates.filter((c) => Math.hypot(c.x - hero.x, c.z - hero.z) <= range);
  if (inRange.length === 0) return null;
  // Bearing: positive to the right of the view (screen right for a camera behind the hero).
  const bearing = (c: LockCandidate): number => {
    const dx = c.x - hero.x;
    const dz = c.z - hero.z;
    const cross = view.x * dz - view.z * dx;
    const dot = view.x * dx + view.z * dz;
    return -Math.atan2(cross, dot);
  };
  const ordered = [...inRange].sort((a, b) => bearing(a) - bearing(b) || a.id - b.id);
  const at = ordered.findIndex((c) => c.id === current);
  if (at < 0) return pickLockTarget(inRange, hero, view, range);
  if (ordered.length === 1) return ordered[0].id;
  return ordered[(at + dir + ordered.length) % ordered.length].id;
}
