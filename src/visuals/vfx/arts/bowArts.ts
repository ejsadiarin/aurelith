import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { bowLoose } from './arrowArts';
import { chips, puff } from './bladeArts';
import { needle } from './steelArts';
import { gustOff, gustTrail } from './windArts';

/**
 * The bow's skills as matter (#218): moved air, dust, grass and splinters. The
 * arrows are real ones (`Arrows`); the wind is seen by what it carries.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const AIR = 0xdfe8ec;
const PALE = 0xdce8df;
const DUST = 0x9c8560;
const GREEN = 0xc9f0e6;
const WIND = { core: 0xffffff, mid: 0xc9f0e6, edge: 0x7fbfae };
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const N = 24;
const _pts = Array.from({ length: N }, () => new THREE.Vector3());

/** Air drawn in along the shaft while the string is held. `u`: how far drawn. Call every few hundredths. */
export function drawBreath(m: Matter, tip: THREE.Vector3, yaw: number, u: number, s = 1): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.steel.hoop(tip.x + ux * 0.1, tip.y, tip.z + uz * 0.1, yaw, (0.75 - 0.35 * u) * s, 0.1 * s, 0.01 + 0.008 * u, 0.2, AIR, 0.9 + u);
  for (let i = 0; i < 2; i++) {
    const a = rnd(0, TAU);
    const r = rnd(0.5, 0.95) * s;
    const x = tip.x + ux * rnd(0.3, 1.2) - uz * Math.cos(a) * r;
    const y = tip.y + Math.sin(a) * r;
    const z = tip.z + uz * rnd(0.3, 1.2) + ux * Math.cos(a) * r;
    needle(m, x, y, z, THREE.MathUtils.lerp(x, tip.x, 0.8), THREE.MathUtils.lerp(y, tip.y, 0.8), THREE.MathUtils.lerp(z, tip.z, 0.8), 0.014, 0.18, AIR, 1.1, 0, 0.3);
  }
}

/** Longshot leaves: the air torn open along the whole line, and thrown off the string. */
export function longshotLoose(m: Matter, kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, ground: number): void {
  _n.subVectors(to, from).normalize();
  bowLoose(m, from.x, from.y, from.z, _n.x, _n.y, _n.z, ground);
  const yaw = Math.atan2(_n.x, _n.z);
  for (let i = 0; i < 4; i++) {
    const d = 0.6 + i * 2.2;
    m.steel.hoop(from.x + _n.x * d, from.y + _n.y * d, from.z + _n.z * d, yaw, 0.12, 1.15 - i * 0.16, 0.022, 0.3 + i * 0.05, GREEN, 1.5);
  }
  needle(m, from.x, from.y, from.z, to.x, to.y, to.z, 0.05, 0.42, 0xf4fbf8, 2, 0.02, 0.05);
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) puff(m, from.x + _n.x * i * 0.5, ground + 0.12, from.z + _n.z * i * 0.5, -_n.z * side * rnd(2, 5) + _n.x * 3, rnd(0.4, 1.4), _n.x * side * rnd(2, 5) + _n.z * 3, 0.42, 0.8, 0.5, DUST);
  _a.copy(from).setY(from.y - 1.05);
  _b.copy(to).setY(to.y - 1.05);
  // The air behind it closes again only slowly.
  gustTrail(m, kit, _a, _b, 0.45, 4);
  kit.distort(from.x + _n.x, from.y, from.z + _n.z, 0.3);
}

/** It went through somebody. */
export function longshotThrough(m: Matter, x: number, y: number, z: number, dx: number, dz: number, u: number): void {
  const yaw = Math.atan2(dx, dz);
  m.steel.hoop(x + dx * 0.3, y, z + dz * 0.3, yaw, 0.1, 0.9 + u * 0.7, 0.02 + u * 0.014, 0.26, GREEN, 1.4);
  m.steel.fan(x + dx * 0.3, y, z + dz * 0.3, dx, 0.2, dz, 8 + Math.round(u * 8), 9 + u * 5, 0.35, 0.014, 0.4);
  for (let i = 0; i < 5; i++) puff(m, x, y, z, dx * rnd(3, 8) + rnd(-1.5, 1.5), rnd(-0.3, 1.4), dz * rnd(3, 8) + rnd(-1.5, 1.5), 0.32, 0.6, 0.6, PALE);
}

/** Where the volley will come down, for as long as it is on its way. */
export function fallMark(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number, seconds: number): void {
  m.steel.hoop(x, y + 0.09, z, 0, radius * 1.03, radius, 0.05, seconds, GREEN, 1.5, true);
  m.steel.hoop(x, y + 0.08, z, 0, radius, radius * 0.3, 0.02, seconds, AIR, 1, true);
  kit.spawn('sigil', { x, y: y + 0.08, z, from: radius * 2, to: radius * 1.8, duration: seconds, erode: 0.6, spin: 0.8, ...WIND, intensity: 0.8, opacity: 0.4 });
}

/** The volley leaves for the sky. */
export function volleyUp(m: Matter, from: THREE.Vector3, yaw: number, ground: number): void {
  bowLoose(m, from.x, from.y, from.z, Math.sin(yaw) * 0.55, 0.83, Math.cos(yaw) * 0.55, ground);
  m.dustRing(from.x, ground, from.z, 0.8, DUST, 9, 0.9);
}

/** One wave of it: grass and soil jump all over the circle. */
export function fallWave(m: Matter, x: number, soil: (x: number, z: number) => number, z: number, radius: number): void {
  for (let i = 0; i < 5; i++) {
    const a = rnd(0, TAU);
    const r = Math.sqrt(Math.random()) * radius;
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    puff(m, px, soil(px, pz) + 0.1, pz, rnd(-1, 1), rnd(0.8, 2.2), rnd(-1, 1), 0.35, 0.7, 0.5, DUST);
    if (i % 2) m.flakes.spawn({ kind: 'reed', x: px, y: soil(px, pz) + 0.2, z: pz, vx: rnd(-2, 2), vy: rnd(2, 4), vz: rnd(-2, 2), size: rnd(0.16, 0.34), life: rnd(0.7, 1.2), color: 0xa8b05a });
  }
}

/** The arrow of a Parting Shot goes off: a ball of wind that wants out. */
export function partingBurst(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number): void {
  m.steel.hoop(x, y + 0.12, z, 0, 0.4, radius * 1.05, 0.07, 0.4, GREEN, 1.8, true);
  m.steel.hoop(x, y + 0.5, z, 0, 0.3, radius, 0.03, 0.32, GREEN, 1.5, true);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + rnd(-0.2, 0.2);
    const v = rnd(6, 11);
    puff(m, x + Math.cos(a) * 0.4, y + rnd(0.1, 0.7), z + Math.sin(a) * 0.4, Math.cos(a) * v, rnd(0.4, 2.4), Math.sin(a) * v, 0.6, 1, 0.6, i % 2 ? PALE : DUST);
  }
  for (const turn of [0, 2.1, 4.2]) gustOff(m, kit, x, y, z, turn, 0.8);
  chips(m, x, y + 0.1, z, 10, 6, 0, 0, 0.1);
  kit.distort(x, y + 0.7, z, 0.22);
}

/** The hand closes: every arrow hears it. */
export function homeCall(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 3; i++) m.steel.hoop(x, y + 0.7 + i * 0.35, z, 0, 2.6 - i * 0.5, 0.3, 0.016, 0.34 + i * 0.05, GREEN, 1.2, true);
}

/** A glint up the shaft: this one still stands and hears its archer. */
export function standGlint(m: Matter, x: number, y: number, z: number): void {
  needle(m, x, y + 0.15, z, x, y + 1.05, z, 0.022, 0.5, GREEN, 1.6, 0, 0.5);
}

/** One is pulled out of whatever it stood in. */
export function homeOut(m: Matter, x: number, y: number, z: number, dx: number, dz: number): void {
  for (let i = 0; i < 3; i++) puff(m, x, y, z, dx * rnd(1, 4) + rnd(-1, 1), rnd(0.5, 1.8), dz * rnd(1, 4) + rnd(-1, 1), 0.24, 0.6, 0.6, DUST);
  chips(m, x, y, z, 2, 3, dx * 0.4, dz * 0.4, 0.06);
}

/** …and is in the hand again. */
export function homeCatch(m: Matter, x: number, y: number, z: number, yaw: number): void {
  m.steel.hoop(x, y, z, yaw, 0.4, 0.08, 0.014, 0.16, GREEN, 1.4);
}

export function tailwindRise(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  for (const turn of [0, 2.1, 4.2]) gustOff(m, kit, x, y, z, yaw + turn, 1.1);
  m.steel.hoop(x, y + 0.1, z, 0, 1.7, 0.5, 0.045, 0.45, GREEN, 1.5, true);
}

/** The wind at the heels, while Tailwind lasts and the hero moves. */
export function tailwindStep(m: Matter, x: number, y: number, z: number, dx: number, dz: number): void {
  const side = Math.random() < 0.5 ? -1 : 1;
  const px = x - dz * side * 0.35 - dx * 0.5;
  const pz = z + dx * side * 0.35 - dz * 0.5;
  puff(m, px, y + rnd(0.1, 0.9), pz, dx * 4, rnd(0.1, 0.7), dz * 4, 0.22, 0.5, 0.32, PALE);
  needle(m, px, y + rnd(0.4, 1.3), pz, px + dx * 1.2, y + rnd(0.4, 1.3), pz + dz * 1.2, 0.012, 0.22, AIR, 0.9, 0, 0.4);
}

/** The Ultimate's draw: the wind of the whole field comes to one point. */
export function horizonGather(m: Matter, kit: VfxKit, tip: THREE.Vector3, yaw: number, ground: number, u: number): void {
  drawBreath(m, tip, yaw, u, 1.6 + u);
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const start = rnd(0, TAU);
  const wide = rnd(2.4, 4.2) * (1.15 - u * 0.5);
  const back = rnd(-1.5, 3.5);
  for (let i = 0; i < N; i++) {
    const v = i / (N - 1);
    const a = start + v * 4.4;
    const r = wide * (1 - v) ** 1.4 + 0.05;
    _pts[i].set(tip.x + ux * back * (1 - v) - uz * Math.cos(a) * r, Math.max(ground + 0.2, tip.y + Math.sin(a) * r), tip.z + uz * back * (1 - v) + ux * Math.cos(a) * r);
  }
  kit.ribbon('trail', _pts, N, { width: rnd(0.06, 0.13), duration: 0.42, reveal: 0.5, erode: 0.7, ...WIND, intensity: 1 + u * 0.6, opacity: 0.7 });
  const a = rnd(0, TAU);
  const r = rnd(2.5, 4.5);
  puff(m, tip.x + Math.cos(a) * r, ground + 0.15, tip.z + Math.sin(a) * r, -Math.cos(a) * 6, rnd(0.6, 2), -Math.sin(a) * 6, 0.5, 0.8, 0.55, DUST);
}

export function horizonLoose(m: Matter, kit: VfxKit, from: THREE.Vector3, yaw: number, ground: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  bowLoose(m, from.x, from.y, from.z, ux, 0, uz, ground);
  for (let i = 0; i < 4; i++) m.steel.hoop(from.x + ux * i * 1.4, from.y, from.z + uz * i * 1.4, yaw, 0.3, 3.4 - i * 0.5, 0.05, 0.45 + i * 0.06, GREEN, 1.8);
  for (let i = 0; i < 18; i++) {
    const a = yaw + Math.PI + rnd(-1.3, 1.3);
    puff(m, from.x, ground + rnd(0.1, 0.6), from.z, Math.sin(a) * rnd(6, 13), rnd(0.5, 3), Math.cos(a) * rnd(6, 13), 0.8, 1.3, 0.65, i % 3 ? DUST : PALE);
  }
  kit.distort(from.x + ux * 2, from.y, from.z + uz * 2, 0.8);
}

/** One step of the great arrow: its point, the cone of air it pushes, and the ground standing up on both sides. */
export function horizonFly(m: Matter, kit: VfxKit, at: THREE.Vector3, yaw: number, ground: number, speed: number, half: number, beat: number, gone: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  // Never behind the archer.
  const edge = Math.min(5, gone);
  const tail = Math.min(9, gone);
  // The head: four long edges that meet in a point.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.785 + beat * 0.12;
    const r = half * 0.62;
    const sx = -uz * Math.cos(a) * r;
    const sz = ux * Math.cos(a) * r;
    needle(m, at.x - ux * edge + sx, Math.max(ground + 0.2, at.y + Math.sin(a) * r), at.z - uz * edge + sz, at.x + ux * 1.6, at.y, at.z + uz * 1.6, 0.13, 0.13, 0xf2fbf7, 2.2, 0, 0.1);
  }
  needle(m, at.x - ux * tail, at.y, at.z - uz * tail, at.x + ux * 1.6, at.y, at.z + uz * 1.6, 0.2, 0.18, 0xffffff, 2.4, 0, 0.1);
  if (beat % 2 === 0) m.steel.hoop(at.x - ux, at.y, at.z - uz, yaw, half * 0.35, half * 1.15, 0.05, 0.36, GREEN, 1.5);
  if (beat % 3 === 0) m.steel.hoop(at.x - ux * 1.5, at.y, at.z - uz * 1.5, yaw, half * 0.5, half * 1.7, 0.09, 0.5, AIR, 1.3);
  if (beat % 8 === 0) kit.distort(at.x, at.y, at.z, 0.25);
  for (const side of [-1, 1]) {
    const v = rnd(5, 9);
    m.volumes.spawn({ sheet: 'puff', x: at.x - uz * side * 0.8, y: ground + 0.4, z: at.z + ux * side * 0.8, vx: -uz * side * v + ux * speed * 0.16, vy: rnd(4, 8), vz: ux * side * v + uz * speed * 0.16, drag: 2.2, size: 1.2, grow: rnd(2.8, 4.2), life: rnd(1, 1.7), snap: 1.5, from: 0.1, fadeOut: 0.65, opacity: 0.55, smoke: DUST, heat: 0 });
    m.flakes.spawn({ kind: 'reed', x: at.x, y: ground + rnd(0.3, 2.4), z: at.z, vx: ux * rnd(12, 22) - uz * side * rnd(2, 7), vy: rnd(3, 8), vz: uz * rnd(12, 22) + ux * side * rnd(2, 7), size: rnd(0.24, 0.5), life: rnd(1, 1.8), color: 0xa8b05a });
  }
  chips(m, at.x, ground + 0.2, at.z, 3, 7, ux * 0.6, uz * 0.6, 0.16);
}

export function horizonEnd(m: Matter, kit: VfxKit, at: THREE.Vector3, yaw: number, ground: number, half: number): void {
  partingBurst(m, kit, at.x, ground, at.z, half * 1.5);
  m.steel.hoop(at.x, at.y, at.z, yaw, 0.5, half * 2, 0.06, 0.6, GREEN, 1.7);
}
