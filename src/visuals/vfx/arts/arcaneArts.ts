import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import type { LightMotes } from '../LightMotes';
import { zoltraakWake } from './matterArts';

/** Looks of Zoltraak's kin (#112). The beams are `LightBeam`s, the circles `RuneCircle`s: here is what they do to the air, and what they leave. */
const ARCANE = { core: 0xf2f4ff, mid: 0x7f86ff, edge: 0x2a1fd8 };

/** A shot meets something. */
export function shotLand(kit: VfxKit, m: Matter, x: number, y: number, z: number, ground: number, big: number): void {
  kit.spawn('ring', { x, y: Math.max(y, ground + 0.12), z, from: 0.2, to: 0.9 * big, duration: 0.22, erode: 0.4, ...ARCANE, intensity: 0.8 });
  m.light(x, y + 0.3, z, ARCANE.mid, 2 * big, 5 * big, 0.1);
  if (y - ground < 1.6) m.dustRing(x, ground, z, 0.7 * big, 0xa88f6c, 6);
}

/** What is left of a shot: a few motes of its light, waking along the way it went as it closes. */
export function zoltraakMotes(motes: LightMotes, points: readonly THREE.Vector3[], n: number, radius: number, after: number): void {
  for (let k = 0; k < n; k++) {
    const f = ((k + Math.random()) / n) * (points.length - 1.01);
    const i = Math.floor(f);
    _p.lerpVectors(points[i], points[i + 1], f - i);
    const a = rnd(0, Math.PI * 2);
    const r = radius * rnd(0.2, 1.1);
    motes.spawn({ x: _p.x + Math.cos(a) * r, y: _p.y + Math.sin(a) * r, z: _p.z + Math.sin(a * 1.7) * r, vx: Math.cos(a) * 0.5, vy: rnd(0, 0.5), vz: Math.sin(a) * 0.5, size: rnd(0.035, 0.075) * (1 + radius * 0.35), life: rnd(0.9, 1.9), delay: after + rnd(0, 0.35), color: pick() });
  }
}

/** And of its circle: the rim comes apart. */
export function circleMotes(motes: LightMotes, at: THREE.Vector3, to: THREE.Vector3, radius: number, n: number, after: number): void {
  _p.subVectors(to, at).normalize();
  const l = Math.hypot(_p.x, _p.z) || 1;
  const sx = _p.z / l;
  const sz = -_p.x / l;
  for (let k = 0; k < n; k++) {
    const a = ((k + Math.random()) / n) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    motes.spawn({ x: at.x + sx * c * radius, y: at.y + s * radius, z: at.z + sz * c * radius, vx: sx * c * 0.7, vy: s * 0.5 + 0.2, vz: sz * c * 0.7, size: rnd(0.035, 0.07) * (1 + radius * 0.12), life: rnd(0.8, 1.6), delay: after + rnd(0, 0.2), color: pick() });
  }
}

// ---- the Grand Circle ----------------------------------------------------------------------

const _p = new THREE.Vector3();
const BLUES = [0xd4d8ff, 0x8f96ff, 0x5b57ff, 0x5b57ff] as const;
const pick = (): number => BLUES[Math.floor(Math.random() * BLUES.length)];
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** While it is written: light runs in from all round toward the middle. */
export function grandGather(m: Matter, at: THREE.Vector3, dir: THREE.Vector3, u: number): void {
  for (let i = 0; i < 3; i++) {
    const a = rnd(0, Math.PI * 2);
    const r = rnd(4, 7.5);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    // Across the circle's own plane.
    _p.set(at.x + dir.z * x, Math.max(at.y - 3, at.y + y), at.z - dir.x * x);
    const life = rnd(0.35, 0.6);
    m.flakes.spawn({ kind: 'petal', x: _p.x, y: _p.y, z: _p.z, vx: (at.x - _p.x) / life, vy: (at.y - _p.y) / life, vz: (at.z - _p.z) / life, size: rnd(0.05, 0.12), life, color: pick() });
  }
  m.light(at.x, at.y, at.z, 0x5b57ff, 6 + u * 34, 10 + u * 12, 0.1);
}

/** It leaves: rings of broken air down its way. */
export function grandLoose(m: Matter, kit: VfxKit, points: readonly THREE.Vector3[]): void {
  const n = points.length;
  for (let k = 1; k <= 6; k++) {
    const i = Math.min(n - 2, 1 + k * 2);
    _p.subVectors(points[i + 1], points[i]).normalize();
    kit.spawn('ring', { x: points[i].x, y: points[i].y, z: points[i].z, normal: _p, from: 1.5, to: 8.5, duration: 0.6, delay: k * 0.025, erode: 0.35, ...ARCANE, intensity: 1.6 });
  }
  const from = points[0];
  const to = points[n - 1];
  m.light(from.x, from.y, from.z, 0x8f92ff, 60, 26, 0.5);
  m.light(to.x, to.y + 1, to.z, 0x5b57ff, 60, 26, 1.2);
  kit.distort(from.x, from.y, from.z, 1);
  zoltraakWake(m, points, n, 2.4);
}

/** While it pours: fine sparks torn off its skin, thrown out and along. */
export function grandSparks(m: Matter, points: readonly THREE.Vector3[], radius: number): void {
  for (let k = 0; k < 7; k++) {
    // Most of them near the circle, where the eye is.
    const f = Math.random() ** 1.7 * (points.length - 1.01);
    const i = Math.floor(f);
    const a = rnd(0, Math.PI * 2);
    _p.lerpVectors(points[i], points[i + 1], f - i);
    const dx = points[i + 1].x - points[i].x;
    const dz = points[i + 1].z - points[i].z;
    const l = Math.hypot(dx, dz) || 1;
    const ox = Math.cos(a) * (dz / l);
    const oz = -Math.cos(a) * (dx / l);
    const oy = Math.sin(a);
    const v = rnd(1.5, 5);
    m.flakes.spawn({ kind: 'petal', x: _p.x + ox * radius, y: _p.y + oy * radius, z: _p.z + oz * radius, vx: ox * v + (dx / l) * 12, vy: oy * v, vz: oz * v + (dz / l) * 12, size: rnd(0.05, 0.15), life: rnd(0.4, 0.9), color: pick() });
  }
  const mid = points[Math.floor(points.length * 0.3)];
  m.light(mid.x, mid.y, mid.z, 0x5b57ff, 26, 22, 0.09);
}
