import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import * as THREE from 'three';

/**
 * The Tide set as matter (#101): real water, moved by `WaterArts` (the wave and
 * the ball are `Water`'s own bodies), and what it throws up round it.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const MIST = 0xaac3d0;
const _pts = Array.from({ length: 14 }, () => new THREE.Vector3());

const mist = (m: Matter, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, opacity = 0.42, color = MIST): void => {
  m.volumes.spawn({ sheet: 'puff', x, y, z, vx, vy, vz, drag: 2, gravity: 0.8, size: size * 0.45, grow: size * rnd(1.1, 1.6), life, from: 0.12, snap: 1.5, fadeOut: 0.7, opacity, smoke: color, heat: 0 });
};

/* ---- Riptide -------------------------------------------------------------- */

/** The tell: water drawn over the ground to the line the wave stands up from. */
export function riptideGather(m: Matter, x: number, z: number, yaw: number, ground: (x: number, z: number) => number, half: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const u = i / 7;
      const across = side * (half * 1.5 - u * half * 1.2);
      const ahead = -1.6 + u * 3.2;
      const px = x + uz * across + ux * ahead;
      const pz = z - ux * across + uz * ahead;
      _pts[i].set(px, ground(px, pz) + 0.12 + Math.sin(u * Math.PI) * 0.35, pz);
    }
    m.water.stream(_pts, 8, { radius: 0.42, duration: 0.6, run: 0.28, body: 0.7, flat: 0.5, foam: 0.9 });
  }
}

/** Foam and spray under a stretch of the running wave. */
export function riptideRun(m: Matter, x: number, y: number, z: number, ux: number, uz: number, height: number): void {
  mist(m, x + ux * 0.8, y + 0.25, z + uz * 0.8, ux * 5, rnd(0.6, 1.8), uz * 5, height * 0.55, rnd(0.6, 1), 0.5);
  m.water.spray(x + ux * height * 0.5, y + 0.2, z + uz * height * 0.5, 5, { speed: 3.4, spread: 0.8, size: 0.05, dx: ux, dy: 0.7, dz: uz, radius: 0.4 });
}

/** A stretch of it meets something that stands: it goes up and over in spray. */
export function riptideCrash(m: Matter, x: number, y: number, z: number, ux: number, uz: number, height: number): void {
  m.water.spray(x - ux * 0.3, y + height * 0.5, z - uz * 0.3, 46, { speed: 7, spread: 0.55, size: 0.07, dx: -ux * 0.3, dy: 1.2, dz: -uz * 0.3, radius: 0.5 });
  mist(m, x - ux * 0.5, y + height * 0.6, z - uz * 0.5, -ux * 2, rnd(3, 5), -uz * 2, 1.7, rnd(0.9, 1.3), 0.55);
}

/** Its end: it falls flat and the water runs on over the ground. */
export function riptideFall(m: Matter, x: number, y: number, z: number, ux: number, uz: number): void {
  m.water.spray(x, y + 0.7, z, 30, { speed: 4.6, spread: 0.8, size: 0.07, dx: ux * 1.1, dy: 0.5, dz: uz * 1.1, radius: 0.6 });
  mist(m, x, y + 0.5, z, ux * 4, 1.2, uz * 4, 1.6, rnd(0.9, 1.4), 0.45);
}

/* ---- Water Prison ----------------------------------------------------------- */

/** The tell: a ring of water winds up out of the ground where it will close. `u` 0–1. */
export function prisonGather(m: Matter, x: number, y: number, z: number, r: number, u: number): void {
  const turn = u * 4 + rnd(-0.2, 0.2);
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 12; i++) {
      const v = i / 11;
      const a = turn + k * Math.PI + v * 3.4;
      const d = r * (1.05 - 0.35 * u * v);
      _pts[i].set(x + Math.cos(a) * d, y + 0.1 + v * (0.35 + u * 1.7), z + Math.sin(a) * d);
    }
    m.water.stream(_pts, 12, { radius: 0.17 + u * 0.1, duration: 0.5, run: 0.22, body: 0.8, foam: 0.6 });
  }
  m.water.spray(x, y + 0.1, z, 14, { speed: 2.6 + u * 2, spread: 0.5, size: 0.05, radius: r * 0.8 });
}

/** Drops falling off the ball while it holds. */
export function prisonDrip(m: Matter, x: number, y: number, z: number, r: number): void {
  m.water.spray(x, y - r * 0.85, z, 2, { speed: 0.6, spread: 0.7, size: 0.06, dy: -0.4, radius: r * 0.4 });
}

/** The ball gives way: all of its water at once. */
export function prisonBurst(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number, ground: number): void {
  m.water.spray(x, y, z, 150, { speed: 6.5, spread: 1.5, size: 0.042, dy: 0.25, radius: r * 0.8 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd(-0.2, 0.2);
    mist(m, x + Math.cos(a) * r * 0.6, y + rnd(-0.4, 0.5), z + Math.sin(a) * r * 0.6, Math.cos(a) * 4, rnd(0, 2), Math.sin(a) * 4, 1.3, rnd(0.5, 0.8), 0.36);
  }
  m.splash(x, ground, z, r * 1.25);
  kit.distort(x, y, z, 0.3);
}

/** Lightning runs round the ball and through it. */
export function prisonShock(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number): void {
  for (let i = 0; i < 9; i++) {
    const a = rnd(0, TAU);
    const tilt = rnd(-1, 1);
    for (let k = 0; k < 7; k++) {
      const b = a + (k / 6) * 2.6;
      const h = Math.sin(b * 1.3 + i) * tilt;
      const w = Math.sqrt(Math.max(0, 1 - h * h)) * r * 1.05;
      _pts[k].set(x + Math.cos(b) * w, y + h * r, z + Math.sin(b) * w);
    }
    kit.ribbon('bolt', _pts, 7, { width: 0.2, jitter: 0.2, duration: rnd(0.16, 0.3), delay: i * 0.025, core: 0xffffff, mid: 0x9adcff, edge: 0x4a6dff, intensity: 1.8 });
  }
  m.light(x, y, z, 0xbfe0ff, 26, 12, 0.35, 0.8);
}

/** Cold shuts it: rime runs over the ball. */
export function prisonFreeze(m: Matter, x: number, y: number, z: number, r: number): void {
  m.crystals.shards(x, y, z, 8, 3, 0.16);
  for (let i = 0; i < 6; i++) mist(m, x + rnd(-r, r), y + rnd(-r, r), z + rnd(-r, r), 0, -0.4, 0, 1.4, 1.2, 0.35, 0xb9cfe2);
  m.light(x, y, z, 0x9fd8ff, 14, 9, 0.5);
}

/** The ball of ice is broken. */
export function prisonShatter(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number): void {
  m.crystals.shards(x, y, z, 30, 8, 0.4);
  m.crystals.shards(x, y, z, 12, 5, 0.75);
  m.coldMist(x, z, r * 1.8, 7);
  m.ground.stamp('ice', x, z, r * 1.3, 0.8);
  m.light(x, y + 0.5, z, 0xc8ecff, 18, 10, 0.35);
  kit.distort(x, y, z, 0.5);
}

/* ---- Rainfall ------------------------------------------------------------------ */

/** The cloud draws together overhead; also called now and then to keep it there. */
export function rainCloud(m: Matter, x: number, y: number, z: number, r: number, n: number, life: number): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + rnd(-0.4, 0.4);
    const d = r * Math.sqrt((i + 0.5) / n);
    const px = x + Math.cos(a) * d;
    const pz = z + Math.sin(a) * d;
    m.volumes.spawn({
      sheet: 'puff', x: px + Math.cos(a) * 1.6, y: y + rnd(-0.4, 0.7), z: pz + Math.sin(a) * 1.6, vx: -Math.cos(a) * 1.7, vz: -Math.sin(a) * 1.7, drag: 1.1, size: r * 0.42, grow: r * rnd(0.75, 1), life: life * rnd(0.85, 1.1),
      from: 0.3, to: 0.75, snap: 1.3, fadeIn: 0.22, fadeOut: 0.35, opacity: 0.82, smoke: i % 3 ? 0x5c6874 : 0x76838f, heat: 0, airy: 1,
    });
  }
}

/** The ground under it: spatter hanging low. */
export function rainMist(m: Matter, x: number, z: number, r: number, ground: (x: number, z: number) => number): void {
  const a = Math.random() * TAU;
  const d = r * Math.sqrt(Math.random());
  const px = x + Math.cos(a) * d;
  const pz = z + Math.sin(a) * d;
  m.volumes.spawn({ sheet: 'puff', x: px, y: ground(px, pz) + 0.25, z: pz, vx: 0.5, vz: 0.3, vy: 0.2, drag: 0.5, size: 1.1, grow: rnd(2, 2.8), life: rnd(0.9, 1.5), fadeIn: 0.25, fadeOut: 0.6, opacity: 0.17, from: 0.4, snap: 1.1, smoke: 0xa9bcc8, heat: 0, airy: 1 });
}
