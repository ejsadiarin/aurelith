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
const GREEN = 0xc9f0e6;

/** The string snaps home: a breath of air thrown off it, and the dust under the front foot. */
export function bowLoose(m: Matter, x: number, y: number, z: number, dx: number, dy: number, dz: number, ground: number): void {
  const yaw = Math.atan2(dx, dz);
  m.steel.hoop(x + dx * 0.25, y + dy * 0.25, z + dz * 0.25, yaw, 0.06, 0.62, 0.011, 0.18, AIR, 1);
  for (let i = 0; i < 4; i++) {
    const v = rnd(1.5, 4);
    m.volumes.spawn({ sheet: 'puff', x: x + dx * 0.2, y: y + dy * 0.2 + rnd(-0.1, 0.1), z: z + dz * 0.2, vx: dx * v + rnd(-0.7, 0.7), vy: dy * v + rnd(-0.4, 0.5), vz: dz * v + rnd(-0.7, 0.7), drag: 5, size: 0.1, grow: rnd(0.24, 0.4), life: rnd(0.2, 0.34), snap: 1.4, from: 0.3, fadeOut: 0.75, opacity: 0.2, smoke: AIR, heat: 0 });
  }
  for (let i = 0; i < 2; i++) puff(m, x - dx * 0.5 + rnd(-0.15, 0.15), ground + 0.1, z - dz * 0.5 + rnd(-0.15, 0.15), -dx * rnd(0.6, 1.6), 0.25, -dz * rnd(0.6, 1.6), 0.24, 0.5, 0.4);
}

const _wake: LineSpawn = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, tail: 0.026, head: 0.026, life: 0.28, color: AIR, heat: 1, cover: 0.6 };

/** One step of the flight: a thread of torn air from where the nock was to where it is. `was` moves on. `strong`: a skill's (#218), wider and in the wind's colour. */
export function arrowWake(m: Matter, was: THREE.Vector3, point: THREE.Vector3, dir: THREE.Vector3, length: number, strong = 1): void {
  const o = _wake;
  o.tail = o.head = 0.026 * strong;
  o.heat = strong > 1 ? 1.7 : 1;
  o.color = strong > 1 ? GREEN : AIR;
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
  // Seen from behind the archer the shaft is a dot: the ring says where it went in.
  m.steel.hoop(x + bx * 0.1, y, z + bz * 0.1, Math.atan2(dir.x, dir.z), 0.08, 0.7, 0.014, 0.2, AIR, 1.1);
  const dust = what === 'body' ? 0xc9b48c : what === 'wood' ? 0xa98a5e : 0xb4ab9c;
  for (let i = 0; i < 6; i++) puff(m, x, y, z, bx * rnd(0.8, 3) + rnd(-2, 2), rnd(-0.4, 1.9), bz * rnd(0.8, 3) + rnd(-2, 2), 0.3, 0.55, 0.75, dust);
  if (what === 'stone') {
    m.steel.fan(x, y, z, bx, 0.35, bz, 9, 6, 0.55, 0.009, 0.4);
    chips(m, x, y, z, 8, 3.6, bx * 0.5, bz * 0.5, 0.07);
    return;
  }
  for (let i = 0; i < 15; i++) {
    const v = rnd(1.4, 4.6);
    m.flakes.spawn({ kind: 'reed', x, y, z, vx: bx * v + rnd(-2.6, 2.6), vy: rnd(0.6, 4), vz: bz * v + rnd(-2.6, 2.6), size: rnd(0.12, 0.32), life: rnd(0.7, 1.4), color: what === 'wood' ? BARK : 0xd8bd80 });
  }
}

/** Cut down in the air: splinters. */
export function arrowBroken(m: Matter, p: THREE.Vector3, dir: THREE.Vector3): void {
  m.steel.fan(p.x, p.y, p.z, -dir.x, 0.4, -dir.z, 8, 5, 0.8, 0.009, 0.35);
  for (let i = 0; i < 8; i++) m.flakes.spawn({ kind: 'reed', x: p.x, y: p.y, z: p.z, vx: dir.x * rnd(-1, 4) + rnd(-2, 2), vy: rnd(0.5, 3.5), vz: dir.z * rnd(-1, 4) + rnd(-2, 2), size: rnd(0.1, 0.28), life: rnd(0.8, 1.5), color: BARK });
}
