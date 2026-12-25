import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { LightMotes } from '../LightMotes';
import type { Matter } from '../matter/Matter';
import { chips, puff } from './bladeArts';
import { cracks, cutLine, needle, straightScar } from './steelArts';

/**
 * The skills of the second pass (#116, #117, #121, #122): Silence, Thousand
 * Points, Swallow Chain, Wake of Blades, Hallowed Ground and Verdict.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _pts = Array.from({ length: 12 }, () => new THREE.Vector3());
const BOLT = { core: 0xffffff, mid: 0xa8d8ff, edge: 0x5a7dff };
const GOLD = { core: 0xfffdf2, mid: 0xffdf8a, edge: 0xe0982a };
const SUNLIGHT = 0xffe3a0;
const STEEL = 0xe4ecff;
const PLUM = 0xc9b4ff;
const DUST = 0x9c8560;

function bolt(kit: VfxKit, ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, jitter: number, duration: number, delay = 0, intensity = 2): void {
  const n = 6;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const off = i === 0 || i === n - 1 ? 0 : jitter;
    _pts[i].set(ax + (bx - ax) * u + rnd(-off, off), ay + (by - ay) * u + rnd(-off, off) * 0.6, az + (bz - az) * u + rnd(-off, off));
  }
  kit.ribbon('bolt', _pts, n, { width, jitter: jitter * 0.35, duration, delay, ...BOLT, intensity });
}

/* ---- Silence ------------------------------------------------------------------ */

/** One step of it: the hero is a line of lightning from A to B, low over a scorched line. */
export function silenceStep(m: Matter, kit: VfxKit, a: THREE.Vector3, b: THREE.Vector3): void {
  bolt(kit, a.x, a.y + 0.9, a.z, b.x, b.y + 0.9, b.z, 0.5, 0.35, 0.34, 0, 2.4);
  bolt(kit, a.x, a.y + 1.2, a.z, b.x, b.y + 0.7, b.z, 0.16, 0.9, 0.5, 0.02, 1.9);
  m.ground.line('char', a.x, a.z, b.x, b.z, 0.5, 0.8);
  m.ground.line('heat', a.x, a.z, b.x, b.z, 0.2, 0.5);
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  for (let i = 0; i < 4; i++) puff(m, a.x, a.y + 0.2, a.z, -Math.sin(yaw) * rnd(3, 7) + rnd(-2, 2), rnd(0.4, 1.6), -Math.cos(yaw) * rnd(3, 7) + rnd(-2, 2), 0.5, 0.9, 0.55, DUST);
  m.light(b.x, b.y + 1.2, b.z, 0xcfe6ff, 20, 12, 0.14, 0.4);
}

/** The blade goes home and nothing moves: thin sparks climb whoever was cut. */
export function silenceHush(kit: VfxKit, x: number, y: number, z: number, height: number): void {
  const a = Math.random() * TAU;
  const r = 0.55;
  bolt(kit, x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, x - Math.cos(a) * r, y + height * rnd(0.5, 1), z - Math.sin(a) * r, 0.05, 0.3, 0.12, 0, 1.4);
}

/** All of it at once: the cut opens and the sky comes down through it. */
export function silenceOpen(m: Matter, kit: VfxKit, x: number, y: number, z: number, height: number, yaw: number): void {
  bolt(kit, x + rnd(-3, 3), y + 22, z + rnd(-3, 3), x, y + 0.1, z, 0.7, 1.1, 0.4, 0, 2.6);
  bolt(kit, x + rnd(-4, 4), y + 18, z + rnd(-4, 4), x, y + 0.1, z, 0.22, 1.5, 0.52, 0.04, 1.8);
  for (const roll of [0.7, -0.6]) m.edges.blade({ x: x - Math.sin(yaw) * 1.6, y: y + height * 0.55, z: z - Math.cos(yaw) * 1.6, yaw, roll, size: 2.1, grow: 2.9, life: 0.3, sweep: 0.18, color: 0xe8f3ff, edge: 1 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rnd(-0.3, 0.3);
    bolt(kit, x, y + 0.4, z, x + Math.cos(a) * 2.6, y + 0.08, z + Math.sin(a) * 2.6, 0.1, 0.4, rnd(0.2, 0.4), i * 0.01, 1.7);
  }
  m.dustRing(x, y, z, 1.7, DUST, 9, 1.4);
  chips(m, x, y + 0.2, z, 8, 7, 0, 0, 0.14);
  m.ground.stamp('char', x, z, 1.9);
  m.light(x, y + 2, z, 0xd6e9ff, 42, 24, 0.28, 0.6);
}

/* ---- Thousand Points ------------------------------------------------------------- */

/** One thrust: the needle of it, and what leaves the point. */
export function pointThrust(m: Matter, kit: VfxKit, tip: THREE.Vector3, yaw: number, reach: number, beat: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const side = ((beat * 7) % 5 - 2) * 0.13;
  const up = ((beat * 3) % 5 - 2) * 0.13;
  const x = tip.x - ux * 1.6 + uz * side;
  const y = tip.y + up;
  const z = tip.z - uz * 1.6 - ux * side;
  needle(m, x, y, z, x + ux * reach, y, z + uz * reach, 0.17, 0.16, 0xe9f4ff, 2.6, 0, 0.4);
  // The points that are not the real one: the eye sees them all at once.
  for (let k = 0; k < 2; k++) {
    const s2 = rnd(-0.75, 0.75);
    const u2 = rnd(-0.55, 0.7);
    needle(m, x + uz * s2, y + u2, z - ux * s2, x + uz * s2 * 1.3 + ux * reach * rnd(0.6, 0.9), y + u2, z - ux * s2 * 1.3 + uz * reach * rnd(0.6, 0.9), 0.08, 0.14, 0xa8d0ff, 2, rnd(0, 0.04), 0.4);
  }
  if (beat % 2 === 0) bolt(kit, tip.x, tip.y, tip.z, tip.x + ux * 2.4 + rnd(-0.6, 0.6), tip.y + rnd(-0.4, 0.5), tip.z + uz * 2.4 + rnd(-0.6, 0.6), 0.16, 0.35, 0.16, 0, 2.2);
  if (beat % 3 === 0) {
    kit.spawn('ring', { x: tip.x + ux * 0.5, y: tip.y, z: tip.z + uz * 0.5, from: 0.2, to: 1.1, duration: 0.2, erode: 0.4, yaw, pitch: Math.PI / 2, ...BOLT, intensity: 1.4 });
    m.light(tip.x + ux, tip.y, tip.z + uz, 0xbfe0ff, 11, 9, 0.12, 0.5);
    puff(m, tip.x - ux * 2, tip.y - 0.9, tip.z - uz * 2, -ux * 3 + rnd(-1, 1), 0.6, -uz * 3 + rnd(-1, 1), 0.4, 0.7, 0.4, DUST);
  }
}

/** A bullet of lightning on its way, drawn from where it was to where it is. */
export function pointBullet(m: Matter, kit: VfxKit, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const len = Math.hypot(bx - ax, bz - az) || 1;
  const back = 2.6 / len;
  needle(m, ax - (bx - ax) * back, ay, az - (bz - az) * back, bx, by, bz, 0.3, 0.1, 0xd9ecff, 3.4, 0, 0.6);
  bolt(kit, ax - (bx - ax) * back, ay, az - (bz - az) * back, bx, by, bz, 0.2, 0.3, 0.12, 0, 2.4);
}

export function pointHit(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  for (let i = 0; i < 3; i++) {
    const a = Math.random() * TAU;
    bolt(kit, x, y, z, x + Math.cos(a) * 1.3, y + rnd(-0.6, 0.9), z + Math.sin(a) * 1.3, 0.12, 0.3, 0.17, 0, 2.2);
  }
  m.light(x, y, z, 0xbfe0ff, 6, 6, 0.1, 0.4);
}

/* ---- Swallow Chain ---------------------------------------------------------------- */

/** Past them and gone: two thin lines crossing where they stood, wind behind the heels. */
export function swallowPass(m: Matter, a: THREE.Vector3, b: THREE.Vector3, beat: number, last: boolean): void {
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (const side of [-1, 1]) needle(m, a.x - uz * side * 0.35, a.y + 0.75 + side * 0.2, a.z + ux * side * 0.35, b.x - uz * side * 0.35, b.y + 0.95 - side * 0.2, b.z + ux * side * 0.35, last ? 0.12 : 0.07, 0.26, side > 0 ? STEEL : PLUM, 2.4, 0, 0.35);
  for (const roll of [0.55, -0.55]) m.edges.blade({ x: b.x - ux * 1.2, y: b.y + 1.05, z: b.z - uz * 1.2, yaw, roll: roll + (beat % 2 ? 0.3 : -0.1), size: last ? 2.3 : 1.5, grow: last ? 3.3 : 2.1, life: last ? 0.34 : 0.22, sweep: 0.22, color: roll > 0 ? STEEL : PLUM, edge: last ? 1.1 : 0.8 });
  const n = 5;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    puff(m, a.x + (b.x - a.x) * u, a.y + 0.15, a.z + (b.z - a.z) * u, ux * 4 + rnd(-1.4, 1.4), rnd(0.3, 1.2), uz * 4 + rnd(-1.4, 1.4), 0.4, 0.8, 0.5, DUST);
  }
  straightScar(m, a.x, a.z, yaw, 0.6, Math.hypot(b.x - a.x, b.z - a.z), 0.05, 4);
}

/* ---- Wake of Blades ------------------------------------------------------------------ */

export function wakeGather(m: Matter, x: number, y: number, z: number, yaw: number, u: number): void {
  const a = yaw + Math.PI + rnd(-1, 1);
  const r = 2.4 * (1 - u * 0.6);
  needle(m, x + Math.sin(a) * r, y + rnd(0.3, 1.8), z + Math.cos(a) * r, x, y + 1, z, 0.045, 0.16, PLUM, 1.8, 0, 0.7);
}

/** The dash: the air split all the way along, held open. */
export function wakeOpen(m: Matter, kit: VfxKit, a: THREE.Vector3, b: THREE.Vector3): void {
  swallowPass(m, a, b, 0, true);
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  for (let i = 0; i < 12; i++) _pts[i].lerpVectors(a, b, i / 11).setY(a.y + (b.y - a.y) * (i / 11) + 1);
  kit.ribbon('trail', _pts, 12, { width: 0.5, duration: 0.7, reveal: 0.12, erode: 0.55, core: 0xffffff, mid: PLUM, edge: 0x5a3fae, intensity: 1.6 });
  straightScar(m, a.x, a.z, yaw, 0.4, Math.hypot(b.x - a.x, b.z - a.z), 0.12, 6);
}

/** One beat of what it left behind: cuts out of nowhere, crossed, all along it. */
export function wakeSlash(m: Matter, a: THREE.Vector3, b: THREE.Vector3, half: number, n: number, last: boolean): void {
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (let i = 0; i < n; i++) {
    const u = (i + Math.random()) / n;
    const off = rnd(-0.55, 0.55) * half;
    const x = a.x + (b.x - a.x) * u - uz * off;
    const z = a.z + (b.z - a.z) * u + ux * off;
    const y = a.y + (b.y - a.y) * u + rnd(0.6, 1.7);
    const t = rnd(0, TAU);
    const long = half * rnd(0.9, 1.4) * (last ? 1.6 : 1);
    cutLine(m, x, y, z, Math.cos(t) * ux - Math.sin(t) * uz, rnd(-0.6, 0.6), Math.cos(t) * uz + Math.sin(t) * ux, long, last ? 0.1 : 0.06, last ? 0.34 : 0.2, i % 3 ? STEEL : PLUM, last ? 3 : 2.3, u * 0.08);
    if (i % 2 === 0) m.edges.blade({ x: x - ux * 0.8, y, z: z - uz * 0.8, yaw: yaw + rnd(-1.4, 1.4), roll: rnd(-1.3, 1.3), size: long * 0.8, grow: long * 1.1, life: last ? 0.3 : 0.18, delay: u * 0.08, sweep: 0.3, color: i % 4 ? STEEL : PLUM, edge: 0.75 });
    if (i % 3 === 0) puff(m, x, a.y + 0.2, z, rnd(-2, 2), rnd(0.8, 2), rnd(-2, 2), 0.4, 0.8, 0.4, DUST);
  }
  if (last) m.light((a.x + b.x) / 2, a.y + 1.4, (a.z + b.z) / 2, 0xd9ccff, 20, 18, 0.25);
}

/* ---- Hallowed Ground --------------------------------------------------------------------- */

/** The sword goes into the ground, and light runs out of it in a wheel. */
export function hallowPlant(m: Matter, kit: VfxKit, at: THREE.Vector3, radius: number, seconds: number): void {
  const { x, y, z } = at;
  // The ring goes with whoever planted it.
  kit.spawn('sigil', { x, y: y + 0.08, z, on: at, from: radius * 0.8, to: radius * 2, duration: seconds, erode: 0.2, spin: 0.16, ...GOLD, intensity: 1.7, opacity: 0.9 });
  kit.spawn('ring', { x, y: y + 0.1, z, from: 1, to: radius * 2, duration: 0.6, erode: 0.3, ...GOLD, intensity: 2.6 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    needle(m, x + Math.cos(a) * 0.6, y + 0.15, z + Math.sin(a) * 0.6, x + Math.cos(a) * radius, y + 0.15, z + Math.sin(a) * radius, 0.12, 0.5, SUNLIGHT, 2.4, 0.02, 0.2);
    puff(m, x + Math.cos(a), y + 0.2, z + Math.sin(a), Math.cos(a) * rnd(6, 10), rnd(0.5, 1.8), Math.sin(a) * rnd(6, 10), 0.8, 1.4, 0.7, 0xb8a078);
  }
  cracks(m, x, z, 9, radius * 0.7, 0.09, seconds);
  chips(m, x, y + 0.2, z, 14, 7, 0, 0, 0.16);
  m.light(x, y + 2, z, 0xffd98a, 34, 22, 0.8);
  kit.distort(x, y + 1, z, 0.5);
}

/** It keeps breathing: a ring runs out, light stands up off the rim. */
export function hallowBreath(m: Matter, kit: VfxKit, x: number, y: (x: number, z: number) => number, z: number, radius: number, beat: number): void {
  if (beat % 2 === 0) kit.spawn('ring', { x, y: y(x, z) + 0.1, z, from: 1, to: radius * 2, duration: 1.1, erode: 0.5, ...GOLD, intensity: 1.2, opacity: 0.7 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + beat * 0.37;
    const px = x + Math.cos(a) * radius;
    const pz = z + Math.sin(a) * radius;
    const py = y(px, pz);
    needle(m, px, py, pz, px, py + rnd(1.6, 2.8), pz, 0.14, 0.7, SUNLIGHT, 1.6, rnd(0, 0.25), 0.4);
    m.flakes.spawn({ kind: 'petal', x: x + rnd(-1, 1) * radius * 0.8, y: py + 0.2, z: z + rnd(-1, 1) * radius * 0.8, vy: rnd(1.4, 2.8), size: rnd(0.05, 0.1), life: rnd(1, 1.8), color: 0xffe08c });
  }
  m.light(x, y(x, z) + 1.6, z, 0xffd98a, 9, radius * 2, 0.6);
}

/** Somebody is knocked back: the light stands up before them and throws them off, along (dx, dz). */
export function hallowShove(m: Matter, kit: VfxKit, x: number, y: number, z: number, dx: number, dz: number): void {
  const fx = x - dx * 0.7;
  const fz = z - dz * 0.7;
  kit.spawn('ring', { x: fx, y: y + 1, z: fz, from: 0.3, to: 2.2, duration: 0.32, erode: 0.4, ...GOLD, intensity: 2.4, opacity: 0.9, yaw: Math.atan2(dx, dz), pitch: Math.PI / 2 });
  for (let i = -2; i <= 2; i++) {
    const sx = fx - dz * i * 0.3;
    const sz = fz + dx * i * 0.3;
    needle(m, sx, y + 0.1, sz, sx + dx * 0.5, y + 1.9 - Math.abs(i) * 0.35, sz + dz * 0.5, 0.12, 0.35, SUNLIGHT, 2.2, 0.01 * Math.abs(i), 0.3);
    puff(m, fx, y + 0.15, fz, dx * rnd(3, 5) - dz * i, rnd(0.3, 0.9), dz * rnd(3, 5) + dx * i, 0.5, 0.9, 0.5, 0xb8a078);
  }
}

/* ---- Verdict --------------------------------------------------------------------------------- */

export function verdictMark(kit: VfxKit, x: number, y: number, z: number, radius: number, seconds: number): void {
  kit.spawn('sigil', { x, y: y + 0.09, z, from: radius * 3, to: radius * 1.9, duration: seconds + 0.25, erode: 0.2, spin: 1.2, ...GOLD, intensity: 2 });
}

/** What the golden sword sheds on its way down (`GoldSword`). Call every step. */
export function verdictFall(motes: LightMotes, x: number, y: number, z: number, u: number): void {
  const h = 25 * (1 - u ** 2.3);
  for (let i = 0; i < 3; i++) motes.spawn({ x: x + rnd(-0.7, 0.7), y: y + h + rnd(3, 10), z: z + rnd(-0.7, 0.7), vy: rnd(0.5, 2), size: rnd(0.05, 0.11), life: rnd(0.5, 1.1), color: i ? 0xffb93a : 0xfff2cc });
}

export function verdictLand(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number): void {
  kit.spawn('ring', { x, y: y + 0.12, z, from: 0.6, to: radius * 2.6, duration: 0.5, erode: 0.35, ...GOLD, intensity: 2.8 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + rnd(-0.2, 0.2);
    m.flakes.slab({ x: x + Math.cos(a) * radius * 0.6, z: z + Math.sin(a) * radius * 0.6, dx: Math.cos(a), dz: Math.sin(a), lean: rnd(0.5, 0.9), height: rnd(0.6, 1.2), width: rnd(0.4, 0.75), stand: rnd(1.4, 2.2), color: i % 2 ? 0xb39b76 : 0x9b8462 });
    puff(m, x + Math.cos(a) * 0.6, y + 0.2, z + Math.sin(a) * 0.6, Math.cos(a) * rnd(5, 9), rnd(0.8, 2.4), Math.sin(a) * rnd(5, 9), 0.8, 1.4, 0.7, 0xb8a078);
  }
  cracks(m, x, z, 8, radius * 1.4, 0.09, 6);
  chips(m, x, y + 0.2, z, 14, 8, 0, 0, 0.16);
  m.light(x, y + 2.4, z, 0xffdf9a, 46, 24, 0.5);
  kit.distort(x, y + 1, z, 0.7);
}
