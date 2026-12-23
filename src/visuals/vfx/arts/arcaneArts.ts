import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';

/** Looks of Zoltraak's kin (#112): plain circles of violet light, thin quick shots, small hard impacts. */
const ARCANE = { core: 0xffffff, mid: 0xc9a2ff, edge: 0x5a2fd0 };

/** A circle that opens facing `normal` and waits until its shot has gone. */
export function circleOpen(kit: VfxKit, x: number, y: number, z: number, normal: THREE.Vector3, size: number, seconds: number, spin: number): void {
  kit.spawn('sigil', { x, y, z, normal, from: size * 0.35, to: size, duration: seconds, erode: 0.25, spin, ...ARCANE, intensity: 0.8, opacity: 0.9 });
}

/** The shot leaves: the circle flares. */
export function circleFire(kit: VfxKit, m: Matter, x: number, y: number, z: number, normal: THREE.Vector3, size: number): void {
  kit.spawn('ring', { x, y, z, normal, from: size * 0.5, to: size * 1.2, duration: 0.16, erode: 0.4, ...ARCANE, intensity: 0.8 });
  m.light(x, y, z, ARCANE.mid, 1.6, 5, 0.08);
}

/** A shot meets something. */
export function shotLand(kit: VfxKit, m: Matter, x: number, y: number, z: number, ground: number, big: number): void {
  kit.spawn('ring', { x, y: Math.max(y, ground + 0.12), z, from: 0.2, to: 0.9 * big, duration: 0.22, erode: 0.4, ...ARCANE, intensity: 0.8 });
  m.light(x, y + 0.3, z, ARCANE.mid, 2 * big, 5 * big, 0.1);
  if (y - ground < 1.6) m.dustRing(x, ground, z, 0.7 * big, 0xa88f6c, 6);
}

/** The shot itself: one thin line of light. Zoltraak's full beam, twelve at a time, would white the screen out. */
export function shotBeam(kit: VfxKit, points: readonly THREE.Vector3[], width: number): void {
  kit.ribbon('trail', points, points.length, { width, duration: 0.26, reveal: 0.2, erode: 0.45, taper: false, ...ARCANE, intensity: 1.7 });
}
