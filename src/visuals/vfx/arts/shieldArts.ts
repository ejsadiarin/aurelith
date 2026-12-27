import * as THREE from 'three';
import type { SpellVfx as Vfx } from '../../Vfx';
import type { Matter } from '../matter/Matter';
import { chips, puff, sparks } from './bladeArts';
import { GOLD } from './guardArts';
import { cracks, steelWheel } from './steelArts';

/** The shield's own skills and the spear's guard (#221): bronze, stone, water; gold only where the sign of the sun is. */
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const DUST = 0x9c8560;
const ROCK = 0x8d7c64;
const BRONZE = { core: 0xffffff, mid: 0xffd27a, edge: 0xff8a1e };
const UP = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();

/** It leaves the arm. */
export function wheelThrow(v: Vfx, x: number, y: number, z: number, yaw: number): void {
  _n.set(Math.sin(yaw), 0, Math.cos(yaw));
  v.kit.spawn('ring', { x: x + _n.x * 0.6, y, z: z + _n.z * 0.6, normal: _n, from: 0.3, to: 1.5, duration: 0.26, erode: 0.4, ...BRONZE, intensity: 1.2 });
  v.matter.dustRing(x, y - 1.1, z, 0.7, DUST, 7, 0.8);
}

/** In flight: a bright rim of moved air round it, and dust drawn up under it. */
export function wheelFly(m: Matter, at: THREE.Vector3, vx: number, vz: number, ground: number, beat: number): void {
  const yaw = Math.atan2(vx, vz);
  m.edges.blade({ x: at.x, y: at.y, z: at.z, yaw, roll: beat % 2 ? 0.08 : -0.08, size: 0.9, grow: 1.25, life: 0.16, sweep: 0.5, color: 0xffe2ac, edge: 0.6 });
  if (beat % 2) return;
  puff(m, at.x, ground + 0.12, at.z, -vx * 0.06 + rnd(-1.4, 1.4), rnd(0.4, 1.2), -vz * 0.06 + rnd(-1.4, 1.4), 0.34, 0.6);
}

/** It goes through somebody, or knocks something out of the air. */
export function wheelBite(v: Vfx, x: number, y: number, z: number, yaw: number): void {
  _n.set(Math.sin(yaw), 0, Math.cos(yaw));
  sparks(v.matter, x, y, z, 1.1);
  v.matter.steel.fan(x, y, z, _n.x, 0.35, _n.z, 26, 10, 0.8, 0.026, 0.8);
  v.kit.spawn('ring', { x, y, z, normal: _n, from: 0.15, to: 1.1, duration: 0.24, erode: 0.4, ...BRONZE, intensity: 1.5 });
}

/** Back on the arm. */
export function wheelCatch(v: Vfx, x: number, y: number, z: number, yaw: number): void {
  sparks(v.matter, x, y, z, 0.6);
  for (let i = 0; i < 4; i++) puff(v.matter, x, y - 1, z, -Math.sin(yaw) * rnd(1, 3) + rnd(-1, 1), 0.3, -Math.cos(yaw) * rnd(1, 3) + rnd(-1, 1), 0.3, 0.6);
}

/** The rim in the ground: stone stands up in a ring, the sign of the sun burns under it, and the sound is seen running out. */
export function tollStrike(v: Vfx, x: number, y: number, z: number, yaw: number, radius: number): void {
  const m = v.matter;
  const n = Math.round(radius * 3.6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.1, 0.1);
    const sx = Math.cos(a);
    const sz = Math.sin(a);
    const r = radius * (i % 2 ? rnd(0.42, 0.54) : rnd(0.78, 0.94));
    m.flakes.slab({ x: x + sx * r, z: z + sz * r, dx: sx, dz: sz, lean: rnd(0.5, 0.9), height: rnd(0.45, 0.95), width: rnd(0.45, 0.85), delay: r * 0.02, stand: rnd(1.2, 2), color: ROCK });
    puff(m, x + sx * 1.2, y + 0.16, z + sz * 1.2, sx * rnd(6, 10), rnd(0.5, 1.8), sz * rnd(6, 10), 0.7, 1.3, 0.7);
  }
  cracks(m, x, z, 9, radius * 0.95, 0.12);
  chips(m, x, y + 0.2, z, 20, 7, 0, 0, 0.16);
  sparks(m, x, y + 0.3, z, 1.6);
  v.sign.stamp('sun', x, y + 0.06, z, yaw, radius * 0.62, 1.3, GOLD, 1.3);
  // Three beats of one bell.
  for (let i = 0; i < 3; i++) v.kit.spawn('ring', { x, y: y + 0.12 + i * 0.35, z, normal: UP, from: 0.5, to: radius * (1.08 - i * 0.12), duration: 0.42 + i * 0.12, delay: i * 0.07, erode: 0.35, ...BRONZE, intensity: 1.9 - i * 0.4 });
  v.kit.distort(x, y + 0.8, z, 0.6);
  m.light(x, y + 1.4, z, GOLD, 16, 13, 0.55);
}

/** Tower Guard comes down: what it took goes out forward. */
export function towerThrown(v: Vfx, x: number, y: number, z: number, yaw: number, u: number): void {
  _n.set(Math.sin(yaw), 0, Math.cos(yaw));
  v.kit.spawn('ring', { x: x + _n.x, y: y + 1.15, z: z + _n.z, normal: _n, from: 0.4, to: 1.6 + u * 1.6, duration: 0.36, erode: 0.35, ...BRONZE, intensity: 1.4 + u * 0.6 });
  for (let i = 0; i < 6 + u * 8; i++) {
    const a = yaw + rnd(-0.7, 0.7);
    puff(v.matter, x + Math.sin(a) * 0.8, y + rnd(0.1, 0.7), z + Math.cos(a) * 0.8, Math.sin(a) * rnd(5, 10), rnd(0.2, 1.2), Math.cos(a) * rnd(5, 10), 0.5, 0.8);
  }
}

/** The shaft turns, and drags a sheet of water round with it. */
export function waterWheel(v: Vfx, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  steelWheel(v.matter, x + ux * 0.75, y + 1.2, z + uz * 0.75, yaw, 1.25, 0.03, 0.42, 0xe4f6ff);
  for (let i = 0; i < 3; i++) v.matter.edges.blade({ x: x + ux * 0.5, y: y + 1.2, z: z + uz * 0.5, yaw, roll: (i / 3) * Math.PI, size: 1.5, grow: 1.9, life: 0.4, sweep: 0.5, delay: i * 0.08, color: 0xa9e2ff, edge: 0.4 });
}

/** The ring of water that washes them back. */
export function waterRing(v: Vfx, x: number, y: number, z: number, radius: number): void {
  const m = v.matter;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    m.splash(x + Math.cos(a) * radius * 0.45, y, z + Math.sin(a) * radius * 0.45, 0.75, Math.cos(a) * 5, Math.sin(a) * 5);
  }
  for (let i = 0; i < 2; i++) v.kit.spawn('ring', { x, y: y + 0.12 + i * 0.3, z, normal: UP, from: 0.7, to: radius * (1.05 - i * 0.2), duration: 0.42, delay: i * 0.06, erode: 0.3, core: 0xffffff, mid: 0xa8e4ff, edge: 0x3a93d8, intensity: 1.4 });
  m.spume(x, y + 0.2, z, radius * 0.6);
}

/** A blow or a shot goes into the turning shaft. */
export function waterTurn(v: Vfx, x: number, y: number, z: number, yaw: number): void {
  _n.set(Math.sin(yaw), 0, Math.cos(yaw));
  sparks(v.matter, x, y, z, 1.1);
  v.matter.splash(x, y - 0.4, z, 0.8, _n.x * 4, _n.z * 4);
  v.kit.spawn('ring', { x, y, z, normal: _n, from: 0.3, to: 2.6, duration: 0.36, erode: 0.4, core: 0xffffff, mid: 0xa8e4ff, edge: 0x3a93d8, intensity: 1.7 });
}
