import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { chips, puff } from './bladeArts';

/**
 * The katana's wind and lightning, and the spear's (#111). Wind is seen in what
 * it carries (dust, reeds, a pale edge where it cuts); lightning is a thin hard
 * line, gone at once, and what it does to the ground.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _pts = Array.from({ length: 16 }, () => new THREE.Vector3());
const DUST = 0x9c8560;
const BOLT = { core: 0xffffff, mid: 0xa8d8ff, edge: 0x5a7dff };
const GUST = { core: 0xf4fbf6, mid: 0xc2dccc, edge: 0x7fa693 };
const GALE = 0xd8eee2;
const REEDS = [0xa8b05a, 0xc9c26a, 0x7f9a4c] as const;

function bolt(kit: VfxKit, ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, jitter: number, duration: number, delay = 0, intensity = 2): void {
  const n = 5;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const off = i === 0 || i === n - 1 ? 0 : jitter;
    _pts[i].set(ax + (bx - ax) * u + rnd(-off, off), ay + (by - ay) * u + rnd(-off, off) * 0.6, az + (bz - az) * u + rnd(-off, off));
  }
  kit.ribbon('bolt', _pts, n, { width, jitter: jitter * 0.35, duration, delay, ...BOLT, intensity });
}

function reed(m: Matter, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
  m.flakes.spawn({ kind: 'reed', x, y, z, vx, vy, vz, size: rnd(0.3, 0.6), life: rnd(0.8, 1.6), color: REEDS[Math.floor(Math.random() * 3)] });
}

/* ---- Flashcut: the wind it goes with ------------------------------------------ */

/** The air follows through the gap: long lines of it twisting shut behind the blade, and all that is loose goes along. */
export function flashGale(m: Matter, kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3): void {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  for (let k = 0; k < 5; k++) {
    const n = 12;
    const phase = (k / 5) * TAU + rnd(-0.3, 0.3);
    const wide = rnd(0.35, 0.8);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const a = phase + u * 4.2;
      const r = wide * (0.35 + 0.65 * Math.sin(Math.PI * u));
      _pts[i].set(from.x + dx * u * 1.12 - uz * Math.cos(a) * r, from.y + (to.y - from.y) * u + 1.05 + Math.sin(a) * r * 0.75, from.z + dz * u * 1.12 + ux * Math.cos(a) * r);
    }
    kit.ribbon('trail', _pts, n, { width: rnd(0.05, 0.12), duration: rnd(0.36, 0.6), reveal: 0.16, erode: 0.55, delay: k * 0.018, ...GUST, intensity: 0.95 });
  }
  const steps = Math.round(len * 1.5);
  for (let i = 0; i < steps; i++) {
    const u = (i + 0.5) / steps;
    const side = i % 2 ? 1 : -1;
    const x = from.x + dx * u;
    const z = from.z + dz * u;
    const y = from.y + (to.y - from.y) * u;
    reed(m, x - uz * side * 0.4, y + rnd(0.2, 1.4), z + ux * side * 0.4, ux * rnd(7, 13) - uz * side * rnd(1, 4), rnd(1, 3.4), uz * rnd(7, 13) + ux * side * rnd(1, 4));
    m.volumes.spawn({ sheet: 'puff', x, y: y + rnd(0.5, 1.4), z, vx: ux * 9 - uz * side * 1.6, vy: rnd(0, 1), vz: uz * 9 + ux * side * 1.6, drag: 2.6, size: 0.45, grow: rnd(1.1, 1.7), life: rnd(0.45, 0.75), delay: u * 0.06, snap: 1.4, from: 0.2, fadeOut: 0.7, opacity: 0.34, smoke: 0xdce8df, heat: 0 });
  }
}

/** Where it stops, the wind does not. */
export function flashGust(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (const roll of [0.16, -0.22]) m.edges.blade({ x, y: y + 1.1, z, yaw, roll, size: 1.1, grow: 2.5, life: 0.3, sweep: 0.2, speed: 13, color: GALE, edge: 0.55 });
  for (let i = 0; i < 9; i++) {
    const a = yaw + rnd(-0.55, 0.55);
    const v = rnd(5, 11);
    puff(m, x + ux * 0.5, y + rnd(0.15, 1), z + uz * 0.5, Math.sin(a) * v, rnd(0.2, 1.4), Math.cos(a) * v, 0.5, 1, 0.45, i % 3 ? DUST : 0xdce8df);
  }
}

/* ---- Gale Draw --------------------------------------------------------------------- */

/** Loosed: one upright stroke, and the ground opened from the feet outward. */
export function galeLoose(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.edges.blade({ x: x + ux * 0.2, y: y + 1.3, z: z + uz * 0.2, yaw, roll: 1.05, size: 2, grow: 3.4, life: 0.34, sweep: 0.26, color: 0xeef8f2, edge: 0.9 });
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) puff(m, x + ux * (0.6 + i * 0.3), y + 0.15, z + uz * (0.6 + i * 0.3), -uz * side * rnd(3, 6) + ux * 4, rnd(0.6, 2), ux * side * rnd(3, 6) + uz * 4, 0.5, 0.9, 0.6, DUST);
  kit.distort(x + ux * 1.4, y + 1.3, z + uz * 1.4, 0.25);
}

/** One step of it on its way: a tall thin edge of air, dust standing up on both sides, reeds pulled along. */
export function galeFly(m: Matter, x: number, y: number, z: number, yaw: number, speed: number, u: number, fire: boolean, beat: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = 2.5 * (1 - u * 0.18);
  if (beat % 2 === 0) {
    // Leaning, so it is seen from behind too: a tall crescent, a thin one inside it, a pale one hanging where it was.
    m.edges.blade({ x: x - ux * s * 0.8, y: y + 1.6, z: z - uz * s * 0.8, yaw, roll: 1.02, size: s, grow: s * 1.05, life: 0.085, speed, color: fire ? 0xffb066 : 0xe9f8ef, edge: fire ? 0.9 : 1.25 });
    m.edges.blade({ x: x - ux * s, y: y + 1.5, z: z - uz * s, yaw, roll: 1.2, size: s * 0.72, grow: s * 0.78, life: 0.12, speed: speed * 0.8, color: fire ? 0xff8a3a : 0xa9d6bc, edge: 0.7 });
    m.edges.blade({ x: x - ux * s * 1.2, y: y + 1.5, z: z - uz * s * 1.2, yaw, roll: 1.02, size: s * 0.95, grow: s * 1.12, life: 0.22, color: fire ? 0xb0663a : 0x8fb7a1, edge: 0.18 });
  }
  if (fire) for (let i = 0; i < 2; i++) m.fireTrail(x + rnd(-0.2, 0.2), y + rnd(0.3, 2.6), z + rnd(-0.2, 0.2), 0.7);
  // With fire on it the dust would hide the lane it leaves dark.
  if (!fire) for (const side of [-1, 1]) {
    const v = rnd(1.6, 3.2);
    m.volumes.spawn({ sheet: 'puff', x: x - uz * side * 0.35, y: y + 0.3, z: z + ux * side * 0.35, vx: -uz * side * v + ux * 5, vy: rnd(2.4, 4.6) * (1 - u * 0.4), vz: ux * side * v + uz * 5, drag: 2.4, size: 0.7, grow: rnd(1.7, 2.6), life: rnd(0.8, 1.3), snap: 1.5, from: 0.1, fadeOut: 0.65, opacity: 0.58, smoke: DUST, heat: 0 });
  }
  if (beat % 2) reed(m, x, y + rnd(0.2, 2.2), z, ux * rnd(9, 16) + rnd(-2, 2), rnd(1.5, 5), uz * rnd(9, 16) + rnd(-2, 2));
  if (beat % 3 === 0) chips(m, x, y + 0.1, z, 2, 4, ux * 0.5, uz * 0.5, 0.09);
}

/** Fire on its back: flames bent forward along the whole blade, and what still burns to either side torn out of the ground towards it. */
export function galeFire(m: Matter, x: number, y: (x: number, z: number) => number, z: number, yaw: number, speed: number, u: number, load: number, reach: number, beat: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (let i = 0; i < 3; i++) {
    const s = rnd(-0.8, 0.8);
    const back = rnd(0.2, 2.4);
    const px = x + uz * s - ux * back;
    const pz = z - ux * s - uz * back;
    const tall = rnd(2.4, 3.4) * (0.75 + 0.45 * load) * (1 - u * 0.15);
    m.volumes.spawn({ sheet: 'flame', x: px, y: y(px, pz) + rnd(-0.1, 0.9), z: pz, vx: ux * speed * 0.7, vz: uz * speed * 0.7, drag: 2.6, size: tall * 0.7, grow: tall, life: rnd(0.3, 0.5), align: 'up', ax: ux * 1.2, az: uz * 1.2, aspect: 1.35, fadeIn: 0.04, fadeOut: 0.5, fps: 56, ramp: 'fire', smoke: 0x2c2420, airy: 2 });
  }
  for (const side of [-1, 1]) {
    const px = x - uz * side * reach * rnd(0.6, 1);
    const pz = z + ux * side * reach * rnd(0.6, 1);
    m.volumes.spawn({ sheet: 'flame', x: px, y: y(px, pz), z: pz, vx: uz * side * 9 + ux * 12, vy: 2.4, vz: -ux * side * 9 + uz * 12, drag: 2, size: 1, grow: 0.5, life: 0.34, align: 'up', ax: uz * side + ux, az: -ux * side + uz, aspect: 1.5, fadeIn: 0.04, fadeOut: 0.4, fps: 56, ramp: 'fire', smoke: 0x2c2420, airy: 2 });
  }
  if (beat % 2 === 0) m.light(x, y(x, z) + 1.6, z, 0xff8a3a, 22, 13, 0.2, 0.3);
}

/** The wind is spent and lets the fire go. */
export function galeFireBurst(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (let i = 0; i < 5; i++) {
    const a = yaw + rnd(-0.6, 0.6);
    m.volumes.spawn({ sheet: 'burst', x: x + ux * 0.6, y: y + rnd(0.8, 1.8), z: z + uz * 0.6, vx: Math.sin(a) * rnd(6, 13), vy: rnd(1, 3), vz: Math.cos(a) * rnd(6, 13), drag: 2.4, size: 1.2, grow: rnd(2.8, 4), life: rnd(0.6, 0.95), snap: 2, from: 0.14, ramp: 'fire', smoke: 0x372b24 });
  }
  chips(m, x, y + 0.2, z, 10, 9, ux, uz, 0.12);
  m.light(x, y + 1.6, z, 0xff9a4a, 44, 22, 0.35, 0.4);
  kit.distort(x, y + 1.4, z, 0.5);
}

/** Someone it lifts: the air turns up under them. */
export function galeLift(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  const turn = Math.random() * TAU;
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 12; i++) {
      const u = i / 11;
      const a = turn + (k / 3) * TAU + u * 5;
      const r = 0.9 - u * 0.3;
      _pts[i].set(x + Math.cos(a) * r, y + 0.1 + u * 3, z + Math.sin(a) * r);
    }
    kit.ribbon('trail', _pts, 12, { width: 0.1, duration: 0.55, reveal: 0.4, erode: 0.5, delay: k * 0.03, ...GUST, intensity: 0.9 });
  }
  m.dustRing(x, y, z, 0.8, DUST, 8, 1.1);
  for (let i = 0; i < 5; i++) {
    const a = Math.random() * TAU;
    reed(m, x + Math.cos(a) * 0.6, y + 0.3, z + Math.sin(a) * 0.6, -Math.sin(a) * 3, rnd(5, 9), Math.cos(a) * 3);
  }
}

/* ---- Skyward, and striking down from the air (#216) ------------------------------------ */

/** Off the ground: the wind turns up round them in a column that leans the way they go, and takes everything loose with it. */
export function skywardGo(m: Matter, kit: VfxKit, x: number, y: number, z: number, dx: number, dz: number, height: number, rise: number): void {
  const turn = Math.random() * TAU;
  for (let k = 0; k < 6; k++) {
    const n = 14;
    const wide = k < 3 ? 0.95 : 1.5;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const a = turn + (k / 3) * TAU + u * (k < 3 ? 6 : 4.2);
      const r = wide * (1.15 - u * 0.55);
      _pts[i].set(x + dx * u + Math.cos(a) * r, y + 0.1 + u * (height + 0.9), z + dz * u + Math.sin(a) * r);
    }
    kit.ribbon('trail', _pts, n, { width: k < 3 ? 0.14 : 0.07, duration: rise + 0.4, reveal: rise * 0.75, erode: 0.5, delay: k * 0.02, ...GUST, intensity: 1 });
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + rnd(-0.2, 0.2);
    const v = rnd(3, 6);
    puff(m, x + Math.cos(a) * 0.5, y + 0.15, z + Math.sin(a) * 0.5, Math.cos(a) * v, rnd(0.5, 1.6), Math.sin(a) * v, 0.6, 1.3, 0.7, i % 3 ? DUST : 0xdce8df);
    if (i % 2) reed(m, x + Math.cos(a) * 0.7, y + 0.2, z + Math.sin(a) * 0.7, dx * 2 - Math.sin(a) * 3, rnd(7, 12), dz * 2 + Math.cos(a) * 3);
  }
  m.dustRing(x, y, z, 1.2, DUST, 12, 1.3);
  kit.distort(x, y + 1.2, z, 0.3);
}

/** On the way up it streams past; at the top it only turns under the feet. */
export function skywardRide(m: Matter, x: number, y: number, z: number, rising: boolean): void {
  const a = Math.random() * TAU;
  const r = rnd(0.35, 0.8);
  m.volumes.spawn({ sheet: 'puff', x: x + Math.cos(a) * r, y: y + rnd(-0.5, 0.1), z: z + Math.sin(a) * r, vx: -Math.sin(a) * 2, vy: rising ? -1.5 : rnd(-1.6, -0.6), vz: Math.cos(a) * 2, drag: 1.8, size: 0.35, grow: rnd(0.8, 1.2), life: rnd(0.3, 0.5), snap: 1.4, from: 0.15, fadeOut: 0.7, opacity: 0.32, smoke: 0xdce8df, heat: 0 });
}

/** The top of it: a flat ring of air under them. */
export function skywardTop(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    puff(m, x + Math.cos(a) * 0.4, y - 0.1, z + Math.sin(a) * 0.4, Math.cos(a) * 4, -0.2, Math.sin(a) * 4, 0.35, 0.8, 0.35, 0xdce8df);
  }
}

/** Down out of the air at somebody: long lines of wind along the way, and the ground gives where it ends. */
export function airStrike(m: Matter, kit: VfxKit, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const turn = Math.random() * TAU;
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      const a = turn + (k / 4) * TAU + u * 2;
      const r = 0.7 * (1 - u * 0.6);
      _pts[i].set(ax + (bx - ax) * u + Math.cos(a) * r, ay + 1 + (by - ay) * u + Math.sin(a) * r * 0.6, az + (bz - az) * u + Math.sin(a) * r);
    }
    kit.ribbon('trail', _pts, 8, { width: 0.1, duration: 0.42, reveal: 0.1, erode: 0.5, ...GUST, intensity: 1.1 });
  }
  m.dustRing(bx, by, bz, 1.5, DUST, 12, 1.3);
  chips(m, bx, by + 0.1, bz, 10, 6, 0, 0, 0.13);
}

/* ---- Thunderstep: the clap ----------------------------------------------------------- */

/** Where it is let go: a bolt out of the sky into the footprints, stone off the ground. */
export function thunderGo(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  bolt(kit, x + rnd(-1.4, 1.4), y + 13, z + rnd(-1.4, 1.4), x, y + 0.1, z, 0.3, 0.9, 0.24, 0, 2.2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rnd(-0.3, 0.3);
    const r = rnd(1.1, 2.1);
    bolt(kit, x, y + 0.25, z, x + Math.cos(a) * r, y + 0.08, z + Math.sin(a) * r, 0.1, 0.22, rnd(0.18, 0.32), i * 0.01, 1.7);
  }
  m.dustRing(x, y, z, 1.4, DUST, 11, 1.3);
  chips(m, x, y + 0.1, z, 10, 6, 0, 0, 0.12);
  m.ground.stamp('char', x, z, 1.2);
  m.light(x, y + 1.6, z, 0xcfe6ff, 28, 16, 0.2, 0.6);
}

/** Where it lands: the clap. The air is thrown aside, the light goes to ground all round. */
export function thunderClap(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (let i = 0; i < 9; i++) {
    const a = yaw + rnd(-1.5, 1.5);
    const r = rnd(1.6, 3.4);
    bolt(kit, x, y + 1, z, x + Math.sin(a) * r, y + 0.08, z + Math.cos(a) * r, i < 3 ? 0.17 : 0.1, 0.36, rnd(0.2, 0.42), 0.02 + i * 0.016, 1.9);
  }
  for (const roll of [0.5, -0.6]) m.edges.blade({ x: x - ux * 0.5, y: y + 1.1, z: z - uz * 0.5, yaw, roll, size: 1.3, grow: 3, life: 0.24, sweep: 0.2, speed: 6, color: 0xdcecfa, edge: 0.8 });
  for (let i = 0; i < 12; i++) {
    const a = yaw + rnd(-1.2, 1.2);
    const v = rnd(5, 11);
    puff(m, x + ux * 0.6, y + 0.2, z + uz * 0.6, Math.sin(a) * v, rnd(0.4, 2), Math.cos(a) * v, 0.6, 1.1, 0.65, DUST);
  }
  chips(m, x + ux, y + 0.2, z + uz, 9, 7, ux * 0.5, uz * 0.5, 0.13);
  m.light(x, y + 1.4, z, 0xcfe6ff, 30, 18, 0.24, 0.7);
  kit.distort(x + ux, y + 1, z + uz, 0.5);
}

/* ---- Skyclap ------------------------------------------------------------------------------- */

/** Up: a bolt that goes the wrong way. */
export function skyRise(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  bolt(kit, x, y + 0.2, z, x + rnd(-1, 1), y + 17, z + rnd(-1, 1), 0.34, 0.8, 0.3, 0, 2.2);
  bolt(kit, x, y + 0.2, z, x + rnd(-2, 2), y + 11, z + rnd(-2, 2), 0.14, 0.9, 0.22, 0.02, 1.7);
  for (let i = 0; i < 6; i++) m.volumes.spawn({ sheet: 'puff', x, y: y + 0.4 + i * 0.9, z, vy: 8 + i * 1.2, drag: 2.6, size: 0.45, grow: 1.4, life: rnd(0.6, 1), snap: 1.5, from: 0.12, fadeOut: 0.7, opacity: 0.45, smoke: 0xb9b6ac, heat: 0 });
  m.dustRing(x, y, z, 1.5, DUST, 12, 1.4);
  chips(m, x, y + 0.1, z, 10, 6, 0, 0, 0.12);
  m.light(x, y + 2, z, 0xcfe6ff, 30, 18, 0.24, 0.6);
}

/** The mark, while he is up there: feelers of it come down first. `u` 0–1. */
export function skyWarn(kit: VfxKit, x: number, y: number, z: number, radius: number, u: number): void {
  const a = Math.random() * TAU;
  const r = radius * (1 - u * 0.6);
  bolt(kit, x + Math.cos(a) * r, y + 0.06, z + Math.sin(a) * r, x + Math.cos(a + 0.7) * r * 0.75, y + 0.1 + u * 0.8, z + Math.sin(a + 0.7) * r * 0.75, 0.08, 0.2, 0.14, 0, 1.3);
}

/** Down: he is the bolt. Three trunks of it at once, the ground thrown up in a crown. */
export function skyStrike(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number, wet: boolean): void {
  bolt(kit, x + rnd(-2, 2), y + 21, z + rnd(-2, 2), x, y + 0.1, z, 0.62, 1.1, 0.34, 0, 2.5);
  bolt(kit, x + rnd(-4, 4), y + 19, z + rnd(-4, 4), x + rnd(-0.6, 0.6), y + 0.1, z + rnd(-0.6, 0.6), 0.22, 1.4, 0.42, 0.03, 1.8);
  bolt(kit, x + rnd(-5, 5), y + 17, z + rnd(-5, 5), x + rnd(-1, 1), y + 0.1, z + rnd(-1, 1), 0.16, 1.5, 0.5, 0.07, 1.6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + rnd(-0.2, 0.2);
    const r = radius * rnd(0.75, 1.15);
    bolt(kit, x, y + 0.5, z, x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, 0.14, 0.4, rnd(0.2, 0.46), i * 0.012, 1.9);
    if (i % 2) m.flakes.slab({ x: x + Math.cos(a) * radius * 0.5, z: z + Math.sin(a) * radius * 0.5, dx: Math.cos(a), dz: Math.sin(a), lean: rnd(0.6, 1), height: rnd(0.6, 1.15), width: rnd(0.45, 0.8), stand: rnd(1.4, 2.2), color: i % 4 === 1 ? 0xa89070 : 0x6d5b4a });
    if (wet) m.water.spray(x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, 12, { speed: 5, spread: 0.5, size: 0.06, dy: 1, radius: 0.3 });
  }
  m.dustRing(x, y, z, radius * 0.75, DUST, 16, 1.9);
  chips(m, x, y + 0.3, z, 20, 9, 0, 0, 0.18);
  m.ground.stamp('char', x, z, radius * 0.75);
  m.ground.stamp('heat', x, z, radius * 0.32);
  m.light(x, y + 2.4, z, 0xd6e9ff, 55, 30, 0.34, 0.7);
  kit.distort(x, y + 1, z, 0.8);
}

/** On to someone who carries a charge. */
export function skyJump(m: Matter, kit: VfxKit, x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
  const mx = (x + tx) / 2;
  const mz = (z + tz) / 2;
  const top = Math.max(y, ty) + 1.6;
  bolt(kit, x, y, z, mx, top, mz, 0.24, 0.5, 0.3, 0, 2.1);
  bolt(kit, mx, top, mz, tx, ty, tz, 0.24, 0.5, 0.3, 0.02, 2.1);
  bolt(kit, tx + rnd(-1, 1), ty + 7, tz + rnd(-1, 1), tx, ty, tz, 0.2, 0.7, 0.24, 0.03, 1.9);
  m.light(tx, ty + 0.4, tz, 0xcfe6ff, 16, 10, 0.2, 0.6);
}

/* ---- Stormlance ------------------------------------------------------------------------------ */

/** Down the line from the point: one straight hard bolt, thinner ones wound round it, the ground scored under it. */
export function lanceBolt(m: Matter, kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, ground: (x: number, z: number) => number): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  bolt(kit, from.x, from.y, from.z, to.x, to.y, to.z, 0.5, 0.2, 0.42, 0, 2.5);
  bolt(kit, from.x, from.y + 0.2, from.z, to.x, to.y + 0.5, to.z, 0.26, 0.55, 0.5, 0.05, 2.2);
  // Out of the far end it goes up and to ground at once.
  bolt(kit, to.x + rnd(-1.5, 1.5), to.y + 9, to.z + rnd(-1.5, 1.5), to.x, to.y, to.z, 0.24, 0.8, 0.3, 0.04, 2);
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 12; i++) {
      const u = i / 11;
      const a = u * 11 + (k / 3) * TAU;
      const r = 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.05)) * rnd(0.6, 1.3);
      _pts[i].set(from.x + dx * u - uz * Math.cos(a) * r, from.y + dy * u + Math.sin(a) * r, from.z + dz * u + ux * Math.cos(a) * r);
    }
    kit.ribbon('bolt', _pts, 12, { width: 0.11, jitter: 0.16, duration: 0.26 + k * 0.09, delay: k * 0.02, ...BOLT, intensity: 1.8 });
  }
  const n = Math.round(len * 1.2);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const side = i % 2 ? 1 : -1;
    const x = from.x + dx * u;
    const z = from.z + dz * u;
    const y = ground(x, z);
    if (i % 2) bolt(kit, x, from.y + dy * u, z, x - uz * side * rnd(0.4, 1.3), y + 0.05, z + ux * side * rnd(0.4, 1.3), 0.08, 0.24, rnd(0.16, 0.34), u * 0.05, 1.5);
    puff(m, x, y + 0.15, z, -uz * side * rnd(2.4, 5) + ux * 3, rnd(0.5, 1.8), ux * side * rnd(2.4, 5) + uz * 3, 0.45, 0.9, 0.62, DUST);
  }
  m.ground.line('char', from.x, from.z, to.x, to.z, 0.55, 0.8);
  m.ground.line('heat', from.x, from.z, to.x, to.z, 0.24, 0.7);
  const y = ground(to.x, to.z);
  m.dustRing(to.x, y, to.z, 1, DUST, 9, 1.2);
  chips(m, to.x, y + 0.3, to.z, 10, 7, ux * 0.4, uz * 0.4, 0.14);
  for (const u of [0.25, 0.8]) m.light(from.x + dx * u, from.y + 0.5, from.z + dz * u, 0xcfe6ff, 26, 15, 0.24, 0.7);
  kit.distort(to.x, to.y, to.z, 0.3);
}

/** Ice in its way bursts: shards, and all the water that was in it at once. */
export function iceToPool(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  m.shatterIce(x, z, 2.4, 8);
  m.crystals.shards(x, y + 1, z, 16, 7, 0.16);
  m.splash(x, y, z, 1.7);
  m.water.spray(x, y + 0.6, z, 50, { speed: 7, spread: 0.9, size: 0.07, dy: 1, radius: 0.5 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rnd(-0.4, 0.4);
    const r = rnd(1.4, 2.6);
    bolt(kit, x, y + 0.2, z, x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, 0.11, 0.3, rnd(0.25, 0.5), 0.05 + i * 0.03, 1.7);
  }
}
