/**
 * Pure hit-shape queries shared by abilities, the debug API and tests (#3).
 */
import type * as THREE from 'three';
import type { Enemy } from '../game/Enemies';
import { hitProbe } from './HitProbe';

export function enemiesInRadius(enemies: readonly Enemy[], center: THREE.Vector3, radius: number): Enemy[] {
  hitProbe.circle(center.x, center.z, radius);
  const out: Enemy[] = [];
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    if (enemy.pos.distanceTo(center) <= radius + enemy.radius) out.push(enemy);
  }
  return out;
}

export function enemiesInCone(
  enemies: readonly Enemy[],
  origin: THREE.Vector3,
  facing: number,
  radius: number,
  halfAngle: number,
  /** Only a look at who is there, no blow. */
  look = false,
): Enemy[] {
  hitProbe.cone(origin.x, origin.z, facing, radius, halfAngle);
  const out: Enemy[] = [];
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const covers = (x: number, z: number): boolean => {
      const dx = x - origin.x;
      const dz = z - origin.z;
      const distance = Math.hypot(dx, dz);
      if (distance > radius + enemy.radius) return false;
      if (distance < 0.001) return true;
      const angle = Math.atan2(dx, dz);
      return Math.abs(Math.atan2(Math.sin(angle - facing), Math.cos(angle - facing))) <= halfAngle;
    };
    if (covers(enemy.pos.x, enemy.pos.z)) out.push(enemy);
    else if (!look) enemy.fighter?.passes((x, _y, z) => covers(x, z));
  }
  return out;
}

/** Distance from a point to a 2D polyline segment. */
export function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Enemies within `width + enemy.radius` of the drawn path. */
export function enemiesAlongPath(
  enemies: readonly Enemy[],
  points: readonly THREE.Vector3[],
  width: number,
): Enemy[] {
  if (points.length === 0) return [];
  hitProbe.path(points, width);
  const out: Enemy[] = [];
  const seen = new Set<number>();
  for (const enemy of enemies) {
    if (!enemy.alive || seen.has(enemy.id)) continue;
    let distance = Infinity;
    if (points.length === 1) {
      distance = Math.hypot(points[0].x - enemy.pos.x, points[0].z - enemy.pos.z);
    } else {
      for (let i = 1; i < points.length; i += 1) {
        distance = Math.min(
          distance,
          distToSegment(
            enemy.pos.x,
            enemy.pos.z,
            points[i - 1].x,
            points[i - 1].z,
            points[i].x,
            points[i].z,
          ),
        );
      }
    }
    if (distance <= width + enemy.radius) {
      seen.add(enemy.id);
      out.push(enemy);
    }
  }
  return out;
}

export function enemiesAlongLine(
  enemies: readonly Enemy[],
  from: THREE.Vector3,
  to: THREE.Vector3,
  width: number,
): Enemy[] {
  return enemiesAlongPath(enemies, [from, to], width);
}
