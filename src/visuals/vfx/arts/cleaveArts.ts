import * as THREE from 'three';
import type { BladePose as SlashFrame } from '../CleaveBlade';
import type { Matter } from '../matter/Matter';

/** #257: Cleave's look: the dust round it; the line and the blade themselves are `CleaveBlade`. */

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _p = new THREE.Vector3();

/** A point `s` metres along the slash. */
const along = (f: SlashFrame, s: number, out: THREE.Vector3): THREE.Vector3 =>
  out.set(f.x - Math.cos(f.yaw) * Math.cos(f.roll) * s, f.y + Math.sin(f.roll) * s, f.z + Math.sin(f.yaw) * Math.cos(f.roll) * s);

/** While it is drawn: dust and slivers of light run in along the ground to the caster's feet and up. `u` 0–1: how far the time has run. */
export function slashGather(m: Matter, x: number, y: number, z: number, u: number): void {
  m.light(x, y + 1.1, z, 0xffd28a, 2 + 4 * u, 6 + 4 * u, 0.12);
  for (let i = 0; i < 3; i++) {
    const a = rnd(0, Math.PI * 2);
    const r = rnd(2.2, 3.6);
    const v = 2.6 + 2 * u;
    // Not straight in: round and in.
    const vx = -Math.sin(a) * v + Math.cos(a) * v * 0.8;
    const vz = -Math.cos(a) * v - Math.sin(a) * v * 0.8;
    m.volumes.spawn({
      sheet: 'puff', x: x + Math.sin(a) * r, y: y + 0.15, z: z + Math.cos(a) * r, vx, vz, vy: 0.5 + u, drag: 0.8, size: rnd(0.35, 0.6), grow: 0.25, life: rnd(0.6, 0.9), from: 0.12, snap: 1.4, fadeOut: 0.6, opacity: 0.4 + 0.2 * u,
      smoke: 0xb8a078, heat: 0,
    });
  }
}

/** The drawn line stands in the world; dust is drawn towards it. */
export function slashHang(m: Matter, f: SlashFrame, seconds: number): void {
  m.light(f.x, f.y, f.z, 0xffe2ae, 5, 12, seconds);
  for (let i = 0; i < 14; i++) {
    along(f, rnd(-1, 1) * f.half, _p);
    const a = rnd(0, Math.PI * 2);
    const r = rnd(0.8, 1.8);
    m.volumes.spawn({
      sheet: 'puff', x: _p.x + Math.sin(a) * r, y: _p.y + rnd(-0.6, 0.6), z: _p.z + Math.cos(a) * r, vx: -Math.sin(a) * r * 2, vz: -Math.cos(a) * r * 2, vy: 0, drag: 1.2, size: rnd(0.4, 0.7), grow: 0.2, life: seconds,
      delay: rnd(0, seconds * 0.4), from: 0.12, snap: 1.4, fadeOut: 0.6, opacity: 0.35, smoke: 0xb8a078, heat: 0,
    });
  }
}

/** It goes: the air it stood in bursts back. */
export function slashLoose(m: Matter, f: SlashFrame): void {
  m.dustRing(f.x, f.y - Math.abs(Math.sin(f.roll)) * f.half * 0.9 - 0.5, f.z, 2.4, 0xb8a078, 10);
  m.light(f.x, f.y, f.z, 0xffe9b8, 8, 16, 0.18);
}

/** One frame of its flight. */
export function slashFly(m: Matter, f: SlashFrame, soil: number, beat: number): void {
  const fx = Math.sin(f.yaw);
  const fz = Math.cos(f.yaw);
  m.light(f.x, f.y, f.z, 0xffe9b8, 4, 14, 0.1);
  if (beat % 2) return;
  for (let i = 0; i < 2; i++) {
    along(f, rnd(-1, 1) * f.half, _p);
    if (_p.y - soil > 2.2) continue;
    const side = i ? 1 : -1;
    m.volumes.spawn({
      sheet: 'puff', x: _p.x, y: soil + 0.3, z: _p.z, vx: -fz * side * rnd(2, 5) + fx * 5, vz: fx * side * rnd(2, 5) + fz * 5, vy: rnd(0.8, 2.4), drag: 2.6, size: 0.6, grow: rnd(1.4, 2.4), life: rnd(0.8, 1.4), from: 0.12,
      snap: 1.5, fadeOut: 0.7, opacity: 0.55, smoke: 0xa88f6c, heat: 0,
    });
  }
}

/** Spent, or stopped by a wall. */
export function slashEnd(m: Matter, f: SlashFrame, soil: number): void {
  m.dustRing(f.x, soil + 0.2, f.z, Math.min(4, f.half), 0xb8a078, 10);
}
