/**
 * #65: the parry's glints from the pooled kit (no new geometry or shaders, so
 * nothing compiles on the first parry): a warm rim as the guard goes up, and on
 * a timed one a hard flash ring, a shock arc and a second rim ring. Sparks and
 * dust come from `guardArts.ts`. `at` is the hero's feet, `dir` the unit
 * ground-plane direction it guards.
 */
import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';

const SHIELD = { core: 0xffffff, mid: 0xffd27a, edge: 0xff7a2a };

const _n = new THREE.Vector3();

/** The guard's centre: chest height, a little in front of the body. */
function front(at: THREE.Vector3, dir: THREE.Vector3, reach: number, height: number): { x: number; y: number; z: number } {
  return { x: at.x + dir.x * reach, y: at.y + height, z: at.z + dir.z * reach };
}

export function parryGuard(kit: VfxKit, at: THREE.Vector3, dir: THREE.Vector3): void {
  _n.set(dir.x, 0, dir.z).normalize();
  const p = front(at, dir, 0.6, 1.15);
  kit.spawn('ring', { ...p, normal: _n, from: 0.55, to: 0.78, duration: 0.24, erode: 0.6, ...SHIELD, intensity: 2.2, opacity: 0.7 });
}

export function parryBreak(kit: VfxKit, at: THREE.Vector3, dir: THREE.Vector3): void {
  _n.set(dir.x, 0, dir.z).normalize();
  const yaw = Math.atan2(dir.x, dir.z);
  const p = front(at, dir, 0.7, 1.15);
  kit.spawn('ring', { ...p, normal: _n, from: 0.5, to: 1.45, duration: 0.24, erode: 0.35, ...SHIELD, intensity: 2, opacity: 0.8 });
  kit.spawn('ring', { ...p, normal: _n, from: 0.4, to: 0.8, duration: 0.34, erode: 0.55, ...SHIELD, intensity: 1.8 });
  kit.spawn('arc', { x: at.x, y: at.y + 1.15, z: at.z, yaw, from: [1.1, 1, 1.1], to: [1.7, 1, 1.7], duration: 0.22, reveal: 0.2, erode: 0.35, ...SHIELD, intensity: 2 });
  kit.distort(p.x, p.y, p.z, 0.22);
}
