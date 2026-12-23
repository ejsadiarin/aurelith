import type * as THREE from 'three';
import type { LineSpawn } from '../matter/Steel';
import type { Matter } from '../matter/Matter';
import { chips, puff } from './bladeArts';

/**
 * The bow (#109): moved air at the string, a thin wake behind the shaft, and
 * where it goes in, what it went into: straw, bark, stone or soil. No glow.
 */
export type ArrowGround = 'body' | 'wood' | 'stone' | 'earth';
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const AIR = 0xdfe8ec;
const BARK = 0x8a6a45;

/** The string snaps home: a breath of air thrown off it, and the dust under the front foot. */
export function bowLoose(m: Matter, x: number, y: number, z: number, dx: number, dy: number, dz: number, ground: number): void {
  const yaw = Math.atan2(dx, dz);
  m.steel.hoop(x + dx * 0.25, y + dy * 0.25, z + dz * 0.25, yaw, 0.05, 0.34, 0.006, 0.14, AIR, 0.6);
  for (let i = 0; i < 4; i++) {
    const v = rnd(1.5, 4);
    m.volumes.spawn({ sheet: 'puff', x: x + dx * 0.2, y: y + dy * 0.2 + rnd(-0.1, 0.1), z: z + dz * 0.2, vx: dx * v + rnd(-0.7, 0.7), vy: dy * v + rnd(-0.4, 0.5), vz: dz * v + rnd(-0.7, 0.7), drag: 5, size: 0.1, grow: rnd(0.24, 0.4), life: rnd(0.2, 0.34), snap: 1.4, from: 0.3, fadeOut: 0.75, opacity: 0.2, smoke: AIR, heat: 0 });
  }
  for (let i = 0; i < 2; i++) puff(m, x - dx * 0.5 + rnd(-0.15, 0.15), ground + 0.1, z - dz * 0.5 + rnd(-0.15, 0.15), -dx * rnd(0.6, 1.6), 0.25, -dz * rnd(0.6, 1.6), 0.24, 0.5, 0.4);
}

const _wake: LineSpawn = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, tail: 0.018, head: 0.018, life: 0.19, color: AIR, heat: 0.8, cover: 0.42 };

/** One step of the flight: a thread of torn air from where the nock was to where it is. `was` moves on. */
export function arrowWake(m: Matter, was: THREE.Vector3, point: THREE.Vector3, dir: THREE.Vector3, length: number): void {
  const o = _wake;
  o.ax = was.x;
  o.ay = was.y;
  o.az = was.z;
  was.copy(point).addScaledVector(dir, -length);
  o.bx = was.x;
  o.by = was.y;
  o.bz = was.z;
  m.steel.line(o);
}

/** It goes in: a tight burst back along its way, of whatever that is. */
export function arrowHit(m: Matter, p: THREE.Vector3, dir: THREE.Vector3, what: ArrowGround): void {
  const { x, y, z } = p;
  const bx = -dir.x;
  const bz = -dir.z;
  if (what === 'earth') {
    for (let i = 0; i < 6; i++) puff(m, x, y + 0.08, z, bx * rnd(0, 1.6) + rnd(-1.4, 1.4), rnd(0.8, 2.6), bz * rnd(0, 1.6) + rnd(-1.4, 1.4), 0.24, 0.7, 0.75);
    chips(m, x, y + 0.05, z, 7, 3.2, bx * 0.3, bz * 0.3, 0.07);
    return;
  }
  const dust = what === 'body' ? 0xc9b48c : what === 'wood' ? 0xa98a5e : 0xb4ab9c;
  for (let i = 0; i < 5; i++) puff(m, x, y, z, bx * rnd(0.8, 3) + rnd(-1.3, 1.3), rnd(-0.4, 1.6), bz * rnd(0.8, 3) + rnd(-1.3, 1.3), 0.2, 0.5, 0.75, dust);
  if (what === 'stone') {
    m.steel.fan(x, y, z, bx, 0.35, bz, 9, 6, 0.55, 0.009, 0.4);
    chips(m, x, y, z, 8, 3.6, bx * 0.5, bz * 0.5, 0.07);
    return;
  }
  for (let i = 0; i < 9; i++) {
    const v = rnd(1.4, 4.6);
    m.flakes.spawn({ kind: 'reed', x, y, z, vx: bx * v + rnd(-1.4, 1.4), vy: rnd(0.4, 3), vz: bz * v + rnd(-1.4, 1.4), size: rnd(0.07, 0.2), life: rnd(0.7, 1.4), color: what === 'wood' ? BARK : 0xd8bd80 });
  }
}

/** Cut down in the air: splinters. */
export function arrowBroken(m: Matter, p: THREE.Vector3, dir: THREE.Vector3): void {
  m.steel.fan(p.x, p.y, p.z, -dir.x, 0.4, -dir.z, 8, 5, 0.8, 0.009, 0.35);
  for (let i = 0; i < 8; i++) m.flakes.spawn({ kind: 'reed', x: p.x, y: p.y, z: p.z, vx: dir.x * rnd(-1, 4) + rnd(-2, 2), vy: rnd(0.5, 3.5), vz: dir.z * rnd(-1, 4) + rnd(-2, 2), size: rnd(0.1, 0.28), life: rnd(0.8, 1.5), color: BARK });
}
