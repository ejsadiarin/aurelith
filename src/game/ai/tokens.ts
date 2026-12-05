/**
 * Group AI (#14): melee attack tokens and separation steering. Pure functions,
 * unit-tested in tests/enemyAi.test.ts.
 *
 * At most `max` melee Hollows engage the hero at once. The rest circle at a
 * distance, which reads like an anime mob and keeps fights legible. A holder keeps its
 * token while it stays within `keep` metres; free tokens go to the nearest
 * contenders.
 */

export interface TokenCandidate {
  id: number;
  /** Distance to the hero (m). */
  distance: number;
  /** Can't hold a token now (staggered, airborne, dying). */
  blocked?: boolean;
}

export function assignTokens(candidates: readonly TokenCandidate[], holders: ReadonlySet<number>, max: number, keep = 9): Set<number> {
  const next = new Set<number>();
  for (const c of candidates) {
    if (holders.has(c.id) && !c.blocked && c.distance <= keep && next.size < max) next.add(c.id);
  }
  if (next.size >= max) return next;
  const free = candidates.filter((c) => !next.has(c.id) && !c.blocked).sort((a, b) => a.distance - b.distance || a.id - b.id);
  for (const c of free) {
    if (next.size >= max) break;
    next.add(c.id);
  }
  return next;
}

export interface Body2 {
  x: number;
  z: number;
  radius: number;
}

/**
 * Separation steering: a push away from close neighbours, stronger the deeper
 * the overlap of their personal spaces (`radius × space`). Writes into `out`.
 */
export function separation(self: Body2, others: readonly Body2[], space: number, out: { x: number; z: number }): { x: number; z: number } {
  out.x = 0;
  out.z = 0;
  for (const o of others) {
    if (o === self) continue;
    const dx = self.x - o.x;
    const dz = self.z - o.z;
    const reach = (self.radius + o.radius) * space;
    const d2 = dx * dx + dz * dz;
    if (d2 >= reach * reach || d2 < 1e-8) continue;
    const d = Math.sqrt(d2);
    const w = (reach - d) / reach;
    out.x += (dx / d) * w;
    out.z += (dz / d) * w;
  }
  return out;
}

/**
 * Point on the circling ring for a Hollow without a token. It drifts around
 * the hero (sign = direction) and keeps `ring` metres out.
 */
export function circlePoint(heroX: number, heroZ: number, selfX: number, selfZ: number, ring: number, sign: number, step: number): { x: number; z: number } {
  const angle = Math.atan2(selfX - heroX, selfZ - heroZ) + sign * step;
  return { x: heroX + Math.sin(angle) * ring, z: heroZ + Math.cos(angle) * ring };
}
