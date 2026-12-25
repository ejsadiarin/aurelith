import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { chips, puff } from './bladeArts';
import { needle } from './steelArts';

/** Bare hands (#119): Elsewhere, Lodestone and Recoil. One draws in, one drives out, one is simply not there any more. */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const BLUE = { core: 0xf2fbff, mid: 0x4fa8ff, edge: 0x1a3fd0 };
/** The weight itself: darker than the light round it. */
const DEEP = { core: 0x9fd2ff, mid: 0x1f74ff, edge: 0x0618a8 };
const RED = { core: 0xfff4ee, mid: 0xff5a4a, edge: 0xb0101c };
const DUST = 0x9c8560;

/** Gone: the air falls into the place, and thin lines of it shut. */
export function elsewhereGo(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd(-0.2, 0.2);
    const h = rnd(0.2, 1.9);
    needle(m, x + Math.cos(a) * 1.7, y + h, z + Math.sin(a) * 1.7, x, y + 1, z, 0.05, 0.18, i % 2 ? 0x9fd0ff : 0xe6f3ff, 2.2, 0, 0.75);
  }
  kit.spawn('ring', { x, y: y + 1, z, from: 2.2, to: 0.1, duration: 0.2, erode: 0.5, pitch: Math.PI / 2, ...BLUE, intensity: 1.6, ease: 'in' });
  m.dustRing(x, y, z, 0.7, DUST, 6, 0.8);
  m.light(x, y + 1.2, z, 0x8fc4ff, 12, 9, 0.16);
}

/** There: pushed out of the way of someone who was not here before. */
export function elsewhereCome(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  kit.spawn('ring', { x, y: y + 1, z, from: 0.2, to: 2.8, duration: 0.26, erode: 0.4, yaw, pitch: Math.PI / 2, ...BLUE, intensity: 1.8 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    puff(m, x, y + 0.2, z, Math.cos(a) * rnd(4, 7), rnd(0.3, 1.2), Math.sin(a) * rnd(4, 7), 0.5, 0.9, 0.6, DUST);
  }
  m.light(x, y + 1.2, z, 0xbfe0ff, 16, 11, 0.2);
  kit.distort(x, y + 1, z, 0.35);
}

/** The blue weight in the air, every step: lines falling into it from all round, the ground lifted towards it. */
export function lodestoneHang(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number, reach: number, ground: number): void {
  kit.spawn('orb', { x, y, z, from: r * 1.9, to: r * 1.5, duration: 0.09, erode: 0.8, ...DEEP, intensity: 1.7 });
  // What falls in goes round it first, in a tilted wheel of light.
  kit.spawn('ring', { x, y, z, from: r * 3.4, to: r * 2.1, duration: 0.16, erode: 0.45, yaw: 0.5, pitch: 0.42, ...BLUE, intensity: 1.5, ease: 'in' });
  for (let i = 0; i < 3; i++) {
    const a = Math.random() * TAU;
    const far = reach * rnd(0.55, 1);
    const twist = a + 0.8;
    needle(m, x + Math.cos(a) * far, ground + rnd(0.2, 3), z + Math.sin(a) * far, x + Math.cos(twist) * r, y, z + Math.sin(twist) * r, 0.06, 0.24, i ? 0x7fbcff : 0xe8f5ff, 2.2, 0, 0.7);
  }
  const a = Math.random() * TAU;
  const d = reach * rnd(0.3, 0.9);
  puff(m, x + Math.cos(a) * d, ground + 0.2, z + Math.sin(a) * d, -Math.cos(a) * 6, rnd(1, 3), -Math.sin(a) * 6, 0.5, 1, 0.5, DUST);
  if (Math.random() < 0.6) m.flakes.spawn({ kind: 'stone', x: x + Math.cos(a) * d, y: ground + 0.2, z: z + Math.sin(a) * d, vx: -Math.cos(a) * d * 1.3, vy: rnd(3, 6), vz: -Math.sin(a) * d * 1.3, size: rnd(0.07, 0.2), life: 0.9, color: 0x7a6c5e });
  m.light(x, y, z, 0x5aa6ff, 12, reach * 1.6, 0.1);
}

/** The cursor is on it and Elsewhere could take it: a ring round the ball. */
/** Somebody within its reach as it opens: a blue ring closes about their feet. */
export function lodestoneHolds(kit: VfxKit, x: number, y: number, z: number, girth: number): void {
  kit.spawn('ring', { x, y: y + 0.12, z, from: 3.4 + girth * 2, to: 1 + girth * 2, duration: 0.45, erode: 0.35, ...BLUE, intensity: 2.4 });
  kit.spawn('ring', { x, y: y + 0.1, z, from: 1 + girth * 2, to: 1.1 + girth * 2, duration: 1.6, erode: 0.4, ...BLUE, intensity: 1.3, opacity: 0.8 });
}

export function lodestoneMarked(kit: VfxKit, x: number, y: number, z: number): void {
  kit.spawn('ring', { x, y, z, from: 1.25, to: 1.15, duration: 0.09, erode: 0.2, core: 0xffffff, mid: 0xc9a6ff, edge: 0x8f6bff, intensity: 1.6 });
}

/** Sent off: the air it hung in rings after it. */
export function lodestoneSent(m: Matter, kit: VfxKit, x: number, y: number, z: number, dx: number, dz: number): void {
  const yaw = Math.atan2(dx, dz);
  for (let i = 0; i < 2; i++) kit.spawn('ring', { x: x - dx * i * 0.5, y, z: z - dz * i * 0.5, from: 0.5, to: 2.6 - i * 0.7, duration: 0.3, erode: 0.35, yaw, pitch: Math.PI / 2, ...BLUE, intensity: 2 });
  m.dustRing(x, y - 1.6, z, 1.2, DUST, 8, 1.1);
  m.light(x, y, z, 0x8fc4ff, 22, 14, 0.2);
  kit.distort(x, y, z, 0.4);
}

/** It shuts. */
export function lodestoneShut(m: Matter, kit: VfxKit, x: number, y: number, z: number, reach: number): void {
  kit.spawn('ring', { x, y: y - 0.6, z, from: reach * 1.6, to: 0.3, duration: 0.22, erode: 0.5, ...BLUE, intensity: 2.4, ease: 'in' });
  kit.spawn('orb', { x, y, z, from: 3.2, to: 0.2, duration: 0.26, erode: 0.6, ...BLUE, intensity: 3 });
  chips(m, x, y - 0.6, z, 14, 6, 0, 0, 0.16);
  m.dustRing(x, y - 1.2, z, 2, DUST, 10, 1.5);
  m.light(x, y, z, 0x8fc4ff, 36, 20, 0.3);
  kit.distort(x, y, z, 0.7);
}

/** A red point before the fingers, winding tighter. */
export function recoilGather(m: Matter, kit: VfxKit, x: number, y: number, z: number, u: number): void {
  kit.spawn('orb', { x, y, z, from: 0.3 + u * 0.8, to: 0.25 + u * 0.7, duration: 0.07, erode: 0.8, ...RED, intensity: 2.6 });
  const a = Math.random() * TAU;
  const b = Math.random() * TAU;
  const r = 1.8 - u;
  needle(m, x + Math.cos(a) * Math.sin(b) * r, y + Math.cos(b) * r, z + Math.sin(a) * Math.sin(b) * r, x, y, z, 0.05, 0.14, 0xff8a78, 2.4, 0, 0.7);
  m.light(x, y, z, 0xff5a4a, 6 + u * 14, 9, 0.08);
}

/** Let go: everything ahead is driven off, the ground torn open in front of it. */
export function recoilBlast(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, reach: number, half: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (let i = 0; i < 4; i++) kit.spawn('ring', { x: x + ux * (0.6 + i * reach * 0.2), y, z: z + uz * (0.6 + i * reach * 0.2), from: 0.4 + i * 0.4, to: 3 + i * 1.7, duration: 0.3 + i * 0.05, delay: i * 0.03, erode: 0.35, yaw, pitch: Math.PI / 2, ...RED, intensity: 2.2 });
  const n = Math.round(12 + half * 20);
  for (let i = 0; i < n; i++) {
    // Spread evenly over the fan, however wide it is.
    const a = yaw + (((i * 7) % n) / (n - 1) * 2 - 1) * half + rnd(-0.05, 0.05);
    const far = reach * rnd(0.7, 1);
    needle(m, x, y + rnd(-0.3, 0.3), z, x + Math.sin(a) * far, y + rnd(-0.6, 1.4), z + Math.cos(a) * far, 0.1, rnd(0.2, 0.34), i % 3 ? 0xff7a66 : 0xfff0ea, 2.6, i * 0.004, 0.35);
    const v = rnd(11, 19) * (reach / 13);
    m.volumes.spawn({ sheet: 'puff', x: x + Math.sin(a), y: y - 0.8, z: z + Math.cos(a), vx: Math.sin(a) * v, vy: rnd(0.6, 3), vz: Math.cos(a) * v, drag: 2.4, size: 0.8, grow: rnd(1.8, 2.8), life: rnd(0.9, 1.5), snap: 1.6, from: 0.1, fadeOut: 0.7, opacity: 0.62, smoke: 0xa58c68, heat: 0 });
  }
  chips(m, x + ux, y - 0.8, z + uz, 20, 12, ux, uz, 0.18);
  for (const side of [-0.8, -0.4, 0, 0.4, 0.8]) m.ground.line('heat', x + ux, z + uz, x + Math.sin(yaw + side * half) * reach * 0.8, z + Math.cos(yaw + side * half) * reach * 0.8, 0.5, 0.35);
  m.light(x + ux * 2, y + 0.5, z + uz * 2, 0xff6a55, 46, 24, 0.3);
  kit.distort(x + ux * 2, y, z + uz * 2, 0.9);
}
