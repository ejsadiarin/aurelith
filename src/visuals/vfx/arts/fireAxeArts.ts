import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { chips, puff, sparks } from './bladeArts';

/**
 * The greataxe's skills as matter (#110): fire with weight. Flames stand on
 * the ground, slabs lean out of it, smoke follows; the light is only what the
 * fire throws.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const DUST = 0x9c8560;
const ROCK = 0x86694a;
const SCORCHED = 0x5a4636;
const EMBERS = [0xffb040, 0xff7a24, 0xffd98a] as const;

function embers(m: Matter, x: number, y: number, z: number, n: number, speed: number, up: number, dx = 0, dz = 0): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const v = speed * rnd(0.3, 1);
    m.flakes.spawn({ kind: 'petal', x, y, z, vx: Math.cos(a) * v + dx, vy: up * rnd(0.4, 1), vz: Math.sin(a) * v + dz, size: rnd(0.05, 0.12), life: rnd(0.9, 1.9), color: EMBERS[i % 3] });
  }
}

/** One tongue of flame standing on the ground, leaning (lx, lz). */
export function tongue(m: Matter, x: number, y: number, z: number, size: number, life: number, lx = 0, lz = 0, delay = 0): void {
  m.volumes.spawn({
    sheet: 'flame', x, y: y - 0.12 * size, z, size: size * 0.6, grow: size, life, delay, align: 'up', ax: lx, az: lz, aspect: rnd(1.1, 1.45), fadeIn: 0.08, fadeOut: 0.45, fps: rnd(36, 50), ramp: 'fire', smoke: 0x2c2420, airy: 2, follow: m.snuff,
  });
}

/** Fire along the head of the axe while it is wound up. */
export function axeKindle(m: Matter, grip: THREE.Vector3, tip: THREE.Vector3, u: number): void {
  for (let i = 0; i < 2; i++) {
    const k = rnd(0.7, 1);
    m.fireTrail(grip.x + (tip.x - grip.x) * k, grip.y + (tip.y - grip.y) * k, grip.z + (tip.z - grip.z) * k, 0.3 + u * 0.35);
  }
}

/* ---- Sunrend ------------------------------------------------------------- */

/** The sweep: fire thrown off the whole arc of it. */
export function sunrendSweep(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, range: number): void {
  for (let i = 0; i < 16; i++) {
    const a = yaw + (0.5 - i / 15) * -2.3;
    const sx = Math.sin(a);
    const sz = Math.cos(a);
    m.volumes.spawn({ sheet: 'jet', x: x + sx * range * 0.5, y: y + 1.05, z: z + sz * range * 0.5, vx: sx * 9, vy: rnd(0, 0.8), vz: sz * 9, drag: 3.2, align: 'along', ax: sx, ay: 0, az: sz, size: rnd(1.3, 1.9), grow: rnd(2.4, 3.2), aspect: 0.55, life: rnd(0.4, 0.62), delay: i * 0.004, fadeOut: 0.6, fps: 56, ramp: 'fire', smoke: 0x33281f });
    if (i % 2) puff(m, x + sx, y + 0.15, z + sz, sx * rnd(4, 7), rnd(0.4, 1.4), sz * rnd(4, 7), 0.6, 1.1, 0.6, DUST);
  }
  m.edges.blade({ x, y: y + 1.05, z, yaw, roll: 0.05, size: range * 0.6, grow: range * 0.98, life: 0.26, sweep: 0.26, color: 0xffa85a, edge: 0.7 });
  m.light(x + Math.sin(yaw) * 2, y + 1.4, z + Math.cos(yaw) * 2, 0xff8a3a, 26, 13, 0.5, 0.3);
  kit.distort(x + Math.sin(yaw) * 2, y + 1, z + Math.cos(yaw) * 2, 0.35);
}

/** One step of the wall of fire: tallest in the middle, bent forward by its own speed, the ground split under it. */
export function sunrendWall(m: Matter, x: number, y: (x: number, z: number) => number, z: number, yaw: number, half: number, speed: number, u: number, beat: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const s = ((i + rnd(0.2, 0.8)) / n) * 2 - 1;
    const px = x + uz * s * half - ux * s * s * 0.9;
    const pz = z - ux * s * half - uz * s * s * 0.9;
    const tall = (1.35 - Math.abs(s) * 0.55) * (1 - u * 0.25) * rnd(2.1, 2.9);
    // The crest runs with the wall; what it leaves stands and burns.
    m.volumes.spawn({ sheet: 'flame', x: px, y: y(px, pz) - 0.2, z: pz, vx: ux * speed * 0.8, vz: uz * speed * 0.8, drag: 2.2, size: tall * 0.75, grow: tall, life: rnd(0.36, 0.55), align: 'up', ax: ux * 0.7, az: uz * 0.7, aspect: 1.2, fadeIn: 0.06, fadeOut: 0.5, fps: 52, ramp: 'fire', smoke: 0x2c2420, airy: 2 });
    if (i % 2 === beat % 2) tongue(m, px, y(px, pz), pz, rnd(1, 1.6), rnd(0.8, 1.4), ux * 0.2, uz * 0.2);
  }
  const s = rnd(-0.9, 0.9) * half;
  const px = x + uz * s;
  const pz = z - ux * s;
  puff(m, px, y(px, pz) + 1.5, pz, ux * 5, rnd(1.4, 2.6), uz * 5, 1, 1.7, 0.45, 0x3d322b);
  embers(m, px, y(px, pz) + 0.8, pz, 2, 2, 5, ux * 6, uz * 6);
  if (beat % 2 === 0) chips(m, px, y(px, pz) + 0.1, pz, 3, 5, ux * 0.6, uz * 0.6, 0.14);
  if (beat % 3 === 0) m.light(x, y(x, z) + 1.3, z, 0xff8a3a, 18, 11, 0.3, 0.3);
}

/* ---- Faultline -------------------------------------------------------------- */

/** What is under the ground comes up with it: fire out of the split, a glowing crack left behind. */
export function faultFire(m: Matter, x: number, y: number, z: number, yaw: number, u: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = 0.85 + u * 0.55;
  m.volumes.spawn({ sheet: 'burst', x, y: y + 0.7 * s, z, vx: ux * 2, vz: uz * 2, vy: rnd(2.4, 4), drag: 2.2, size: 0.9 * s, grow: 2.7 * s, life: rnd(0.7, 1), snap: 2, from: 0.16, ramp: 'fire', smoke: 0x372b24 });
  for (const side of [-1, 1]) tongue(m, x - uz * side * 0.95, y, z + ux * side * 0.95, rnd(1.3, 2) * s, rnd(1.2, 2.2), -uz * side * 0.2, ux * side * 0.2, rnd(0, 0.1));
  embers(m, x, y + 0.6, z, 4, 3, 8);
  m.ground.stamp('char', x, z, 1.7 * s);
  m.ground.stamp('heat', x, z, 1.1 * s, 0.6);
  if (u === 0 || u > 0.9) m.light(x, y + 1.2, z, 0xff7a2c, 20, 12, 0.7, 0.35);
}

/* ---- Cinderquake ------------------------------------------------------------------ */

/** The axe in the ground at the feet: a ring of earth heaved up, fire in the cracks between. */
export function cinderSlam(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number, ground: (x: number, z: number) => number, rock = ROCK, scorched = SCORCHED): void {
  const n = Math.round(radius * 3.4);
  const big = Math.sqrt(radius / 4.2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.12, 0.12);
    const sx = Math.cos(a);
    const sz = Math.sin(a);
    const r = radius * (i % 2 ? rnd(0.5, 0.62) : rnd(0.8, 0.95));
    m.flakes.slab({ x: x + sx * r, z: z + sz * r, dx: sx, dz: sz, lean: rnd(0.55, 0.95), height: rnd(0.8, 1.6) * big, width: rnd(0.55, 1) * big, delay: r * 0.022, stand: rnd(1.5, 2.4), color: i % 3 ? rock : scorched });
    const px = x + sx * radius * 0.72;
    const pz = z + sz * radius * 0.72;
    m.volumes.spawn({ sheet: 'burst', x: px, y: ground(px, pz) + 0.4, z: pz, vx: sx * 4, vz: sz * 4, vy: rnd(1.5, 3.4), drag: 2.8, size: 0.7 * big, grow: rnd(1.8, 2.6) * big, life: rnd(0.6, 0.95), delay: radius * 0.015, snap: 1.9, from: 0.16, ramp: 'fire', smoke: 0x362a24 });
    puff(m, x + sx * 1.4, y + 0.2, z + sz * 1.4, sx * rnd(7, 11), rnd(0.6, 2.2), sz * rnd(7, 11), 0.9, 1.6, 0.8, DUST);
  }
  // Cracks run out from the head.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.25, 0.25);
    const r = radius * rnd(0.85, 1.15);
    m.ground.line('heat', x + Math.cos(a) * 0.7, z + Math.sin(a) * 0.7, x + Math.cos(a) * r, z + Math.sin(a) * r, 0.32, 0.55);
  }
  m.ground.stamp('char', x, z, radius);
  chips(m, x, y + 0.3, z, 22, 9, 0, 0, 0.2);
  sparks(m, x, y + 0.3, z, 1.4);
  embers(m, x, y + 0.6, z, 14, 6, 9);
  m.light(x, y + 1.9, z, 0xff8a3a, 20, 18, 0.7, 0.2);
  kit.distort(x, y + 0.6, z, 0.7);
}

/** Someone, or a patch of ground, that was burning goes up: a pillar of it. */
export function cinderErupt(m: Matter, kit: VfxKit, x: number, y: number, z: number, big: boolean): void {
  const s = big ? 1.25 : 0.85;
  for (let i = 0; i < 4; i++) {
    m.volumes.spawn({ sheet: 'burst', x: x + rnd(-0.2, 0.2), y: y + 0.4 + i * 0.75 * s, z: z + rnd(-0.2, 0.2), vy: (3 + i * 2.4) * s, drag: 2.2, size: (1 - i * 0.1) * s, grow: (2.5 - i * 0.3) * s, life: rnd(0.6, 0.9), delay: i * 0.03, snap: 2, from: 0.16, ramp: 'fire', smoke: 0x362a24 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rnd(-0.4, 0.4);
    m.flakes.slab({ x: x + Math.cos(a) * 0.7 * s, z: z + Math.sin(a) * 0.7 * s, dx: Math.cos(a), dz: Math.sin(a), lean: rnd(0.6, 1), height: rnd(0.5, 0.95) * s, width: rnd(0.35, 0.6) * s, stand: rnd(1, 1.7), color: SCORCHED });
  }
  chips(m, x, y + 0.3, z, 9, 7, 0, 0, 0.16);
  embers(m, x, y + 1, z, 8, 4, 10);
  m.dustRing(x, y, z, 0.9 * s, 0x6f5a48, 7, 1.2);
  m.ground.stamp('heat', x, z, 1.1 * s, 0.5);
  m.light(x, y + 1.6, z, 0xff8a3a, big ? 13 : 8, 11, 0.45, 0.2);
  if (big) kit.distort(x, y + 1, z, 0.3);
}

/* ---- Day's Arc ---------------------------------------------------------------------- */

/** The axe in the air, whirling: call every step. A wheel of fire torn off the head, thin and flat. */
export function arcFly(m: Matter, head: THREE.Vector3, vx: number, vz: number, ground: number): void {
  m.volumes.spawn({ sheet: 'jet', x: head.x, y: head.y, z: head.z, vx: vx * 0.25, vy: 0.3, vz: vz * 0.25, drag: 2, align: 'along', ax: vx || 1, ay: 0, az: vz, size: 0.8, grow: 1.5, aspect: 0.5, life: rnd(0.22, 0.36), fadeOut: 0.6, fps: 60, ramp: 'fire', smoke: 0x33281f });
  m.fireTrail(head.x, head.y, head.z, 0.42);
  if (Math.random() < 0.35) puff(m, head.x, ground + 0.15, head.z, vx * 0.1, 0.6, vz * 0.1, 0.4, 0.8, 0.45, DUST);
  if (Math.random() < 0.5) embers(m, head.x, head.y, head.z, 1, 2, 2);
}

export function arcBite(m: Matter, x: number, y: number, z: number, yaw: number): void {
  m.edges.blade({ x: x - Math.sin(yaw) * 0.9, y, z: z - Math.cos(yaw) * 0.9, yaw, roll: 0.1, size: 1, grow: 1.7, life: 0.2, sweep: 0.25, color: 0xffb066, edge: 0.8 });
  sparks(m, x, y, z, 0.9);
  embers(m, x, y, z, 5, 5, 4);
}

/* ---- Unbowed --------------------------------------------------------------------------- */

/** Standing: a ring of low fire round the feet that climbs with all that was taken, the axe hot over it. `u` 0–1 taken, `t` 0–1 time. */
export function unbowedStand(m: Matter, tip: THREE.Vector3, x: number, y: number, z: number, u: number, t: number): void {
  for (let i = 0; i < 2; i++) {
    const a = Math.random() * TAU;
    const r = rnd(1.25, 1.6);
    tongue(m, x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.75 + t * 0.35 + u * 1.3, rnd(0.45, 0.75), -Math.sin(a) * 0.35, Math.cos(a) * 0.35);
  }
  const a = Math.random() * TAU;
  // The air over him shakes, dust and embers go up with it.
  m.flakes.spawn({ kind: 'petal', x: x + Math.cos(a) * 0.9, y: y + 0.1, z: z + Math.sin(a) * 0.9, vx: -Math.sin(a) * 1.6, vy: rnd(2, 4) * (0.7 + u), vz: Math.cos(a) * 1.6, size: rnd(0.05, 0.1), life: rnd(0.7, 1.1), color: EMBERS[Math.floor(Math.random() * 3)] });
  puff(m, x + Math.cos(a) * 1.5, y + 0.1, z + Math.sin(a) * 1.5, Math.cos(a) * 1.2, rnd(0.5, 1.2), Math.sin(a) * 1.2, 0.45, 0.9, 0.4, 0xc8a878);
  m.fireTrail(tip.x, tip.y, tip.z, 0.3 + u * 0.4);
  if (Math.random() < 0.25) {
    m.ground.stamp('heat', x + Math.cos(a) * 1.3, z + Math.sin(a) * 1.3, 0.6, 0.5);
    m.light(x, y + 0.8, z, 0xff9440, 7 + u * 14, 8, 0.25, 0.4);
  }
}

/** A blow taken on the chest: it breaks there. */
export function unbowedTake(m: Matter, x: number, y: number, z: number, yaw: number, u: number): void {
  const px = x + Math.sin(yaw) * 0.55;
  const pz = z + Math.cos(yaw) * 0.55;
  sparks(m, px, y + 1.2, pz, 1 + u);
  embers(m, px, y + 1.2, pz, 6 + Math.round(u * 8), 5, 5);
  for (const side of [-1, 1]) puff(m, x + Math.cos(yaw) * side * 0.4, y + 0.1, z - Math.sin(yaw) * side * 0.4, Math.cos(yaw) * side * 3.4, 0.5, -Math.sin(yaw) * side * 3.4, 0.5, 0.9, 0.7, DUST);
}

/** All of it goes back out. */
export function unbowedBurst(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number, u: number): void {
  const n = 12 + Math.round(u * 8);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.12, 0.12);
    const v = radius * rnd(2.6, 3.6);
    m.volumes.spawn({ sheet: 'burst', x: x + Math.cos(a) * 0.9, y: y + rnd(0.3, 1), z: z + Math.sin(a) * 0.9, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.4, 1.8), drag: 3.6, size: 0.7, grow: rnd(1.4, 2) * (1 + u * 0.4), life: rnd(0.5, 0.85), snap: 1.8, from: 0.17, ramp: 'fire', smoke: 0x3a2e27 });
  }
  m.dustRing(x, y, z, radius * 0.5, DUST, 12, 1.5);
  embers(m, x, y + 1, z, 10 + Math.round(u * 14), 8, 7);
  m.ground.stamp('char', x, z, radius * 0.9, 0.7);
  m.light(x, y + 1.4, z, 0xffa04a, 22 + u * 26, 14, 0.6, 0.1);
  kit.distort(x, y + 1, z, 0.35 + u * 0.4);
}

/* ---- Sunfall ------------------------------------------------------------------------------- */

/** Off the ground: it breaks where he stood. */
export function meteorLeap(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  m.dustRing(x, y, z, 1.9, DUST, 15, 1.6);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.2, 0.2);
    m.flakes.slab({ x: x + Math.cos(a) * 1.1, z: z + Math.sin(a) * 1.1, dx: Math.cos(a), dz: Math.sin(a), lean: rnd(0.7, 1.1), height: rnd(0.4, 0.8), width: rnd(0.4, 0.65), stand: rnd(1.4, 2), color: ROCK });
  }
  for (let i = 0; i < 5; i++) m.volumes.spawn({ sheet: 'puff', x, y: y + i * 0.8, z, vy: 6 + i * 1.6, drag: 2.4, size: 0.7, grow: 1.7, life: rnd(0.8, 1.2), snap: 1.5, from: 0.1, fadeOut: 0.7, opacity: 0.55, smoke: DUST, heat: 0 });
  chips(m, x, y + 0.1, z, 14, 7, 0, 0, 0.15);
  kit.distort(x, y + 0.4, z, 0.35);
}

/** At the top: the axe gathers the light. `u` 0–1. */
export function meteorHang(m: Matter, tip: THREE.Vector3, u: number): void {
  const a = Math.random() * TAU;
  const r = 2.4 * (1 - u * 0.5);
  m.flakes.spawn({ kind: 'petal', x: tip.x + Math.cos(a) * r, y: tip.y + rnd(-1, 1), z: tip.z + Math.sin(a) * r, vx: -Math.cos(a) * r * 4, vy: 0, vz: -Math.sin(a) * r * 4, size: rnd(0.07, 0.14), life: 0.28, color: EMBERS[0] });
  m.fireTrail(tip.x, tip.y, tip.z, 0.5 + u * 0.7, 'sun');
  if (u > 0.8) m.light(tip.x, tip.y, tip.z, 0xffb050, 26, 30, 0.3);
}

/** Coming down: a head of fire with a long tail, straight behind it. */
export function meteorFall(m: Matter, x: number, y: number, z: number, tip: THREE.Vector3, vy: number): void {
  for (let i = 0; i < 3; i++) {
    m.volumes.spawn({ sheet: 'jet', x: x + rnd(-0.4, 0.4), y: y + 1.2 + i * 1.1, z: z + rnd(-0.4, 0.4), vy: vy * 0.12, drag: 1.6, align: 'along', ax: 0, ay: 1, az: 0, size: rnd(2, 2.6), grow: rnd(3, 4), aspect: 0.6, life: rnd(0.24, 0.42), fadeOut: 0.55, fps: 64, ramp: 'fire', smoke: 0x33281f });
  }
  m.fireTrail(tip.x, tip.y, tip.z, 1.25, 'sun');
  m.light(x, y, z, 0xff9a4a, 30, 24, 0.16);
}

/** On top of what `sunfallLand` does: the plain opens, a column stands up out of it, and it rains stone. */
export function meteorLand(m: Matter, x: number, y: number, z: number, radius: number, ground: (x: number, z: number) => number): void {
  for (let i = 0; i < 5; i++) {
    m.volumes.spawn({ sheet: 'burst', x: x + rnd(-0.4, 0.4), y: y + 0.8 + i * 1.15, z: z + rnd(-0.4, 0.4), vy: 5 + i * 3.2, drag: 1.7, size: 2 - i * 0.18, grow: 4.4 - i * 0.45, life: rnd(0.95, 1.35), delay: 0.03 + i * 0.03, snap: 1.9, from: 0.16, ramp: 'fire', smoke: 0x352a24 });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + rnd(-0.12, 0.12);
    const r = radius * rnd(0.85, 1.05);
    m.flakes.slab({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, dx: Math.cos(a), dz: Math.sin(a), lean: rnd(0.45, 0.85), height: rnd(1.2, 2.2), width: rnd(0.7, 1.3), delay: 0.03, stand: rnd(2, 3), color: i % 2 ? ROCK : SCORCHED });
    const c = radius * rnd(1.3, 1.75);
    m.ground.line('heat', x + Math.cos(a) * radius * 0.5, z + Math.sin(a) * radius * 0.5, x + Math.cos(a) * c, z + Math.sin(a) * c, 0.32, 0.6);
    const px = x + Math.cos(a) * radius * 0.7;
    const pz = z + Math.sin(a) * radius * 0.7;
    if (i % 2) tongue(m, px, ground(px, pz), pz, rnd(1.8, 2.7), rnd(1.6, 2.8));
  }
  m.dustRing(x, y, z, radius * 1.05, DUST, 20, 2.4);
  chips(m, x, y + 0.6, z, 26, 13, 0, 0, 0.26);
  m.light(x, y + 2.4, z, 0xffa04a, 70, 34, 0.9, 0.15);
}

/* ---- Rising Sun -------------------------------------------------------------------------------- */

/** It grows over the axe: fire is pulled up off the ground into it, all round. `u` 0–1. */
export function sunGather(m: Matter, sun: THREE.Vector3, r: number, x: number, z: number, ground: (x: number, z: number) => number, u: number): void {
  const a = Math.random() * TAU;
  const d = rnd(3, 9);
  const px = x + Math.cos(a) * d;
  const pz = z + Math.sin(a) * d;
  const py = ground(px, pz);
  m.volumes.spawn({ sheet: 'jet', x: px, y: py + 0.6, z: pz, vx: (sun.x - px) * 2.2, vy: (sun.y - py) * 2.2, vz: (sun.z - pz) * 2.2, drag: 0.8, align: 'along', ax: sun.x - px, ay: sun.y - py, az: sun.z - pz, size: 0.7, grow: 1.7, aspect: 0.4, life: 0.42, fadeOut: 0.5, fps: 60, ramp: 'fire', smoke: 0x33281f });
  tongue(m, px, py, pz, 0.7 + u * 0.9, 0.5);
  const b = Math.random() * TAU;
  m.fireTrail(sun.x + Math.cos(b) * r * 0.75, sun.y + rnd(-0.6, 0.6) * r, sun.z + Math.sin(b) * r * 0.75, Math.max(0.35, r * 0.6), 'sun');
  if (Math.random() < 0.4) m.flakes.spawn({ kind: 'stone', x: px, y: py + 0.1, z: pz, vx: (x - px) * 0.3, vy: rnd(3, 7), vz: (z - pz) * 0.3, size: rnd(0.08, 0.2), life: rnd(0.8, 1.4), color: ROCK });
}

/** The swing that sends it. */
export function sunSend(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.dustRing(x, y, z, 2.6, DUST, 16, 1.8);
  for (let i = 0; i < 10; i++) {
    const a = yaw + rnd(-0.5, 0.5);
    puff(m, x + ux, y + 0.3, z + uz, Math.sin(a) * rnd(8, 14), rnd(0.6, 2), Math.cos(a) * rnd(8, 14), 0.9, 1.5, 0.7, DUST);
  }
  sparks(m, x + ux * 2.2, y + 0.3, z + uz * 2.2, 1.6);
  chips(m, x + ux * 2.2, y + 0.2, z + uz * 2.2, 14, 7, ux * 0.4, uz * 0.4, 0.17);
  kit.distort(x + ux * 2, y + 1, z + uz * 2, 0.5);
}
