import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { oathSteel, petalSteel, reedLastSteel, reedSteel, rushSlamSteel, shieldRing, stillCutSteel, sunderSteel } from './steelArts';

/**
 * The blade skills as matter (#83): steel, moved air, dust, stone, petals and
 * reeds. White belongs to the edge of a blade and nowhere else.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _pts = Array.from({ length: 16 }, () => new THREE.Vector3());

const STEEL = { core: 0xf4f8fb, mid: 0xb4c6d4, edge: 0x5b7488 };
const DUST = 0x9c8560;
const PALE_DUST = 0xad9a76;
const AIR = 0xcfe0ea;
const WARM = 0xffdf9e;
const STONE = 0x9c8a70;
export const PETALS = [0xf08fae, 0xf9c4d2, 0xe56f95] as const;
const REEDS = [0xc9c26a, 0xe6d48c, 0x93a552] as const;
const pick = (from: readonly number[]): number => from[Math.floor(Math.random() * from.length)];

/** A low roll of dust thrown one way. */
export function puff(m: Matter, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, opacity = 0.5, smoke = DUST, delay = 0): void {
  m.volumes.spawn({ sheet: 'puff', x, y, z, vx, vy, vz, drag: 3.2, size, grow: size * rnd(2.2, 3), life: life * rnd(0.8, 1.2), delay, snap: 1.4, from: 0.26, fadeOut: 0.75, opacity: opacity * 0.72, smoke, heat: 0 });
}

/** Sparks where steel meets something hard. */
export function sparks(m: Matter, x: number, y: number, z: number, s: number): void {
  m.volumes.spawn({ sheet: 'burst', x, y, z, size: 0.3 * s, grow: 1.05 * s, life: 0.26, snap: 2.4, from: 0.17, to: 0.7, ramp: 'sun', smoke: 0x6a5c50, glow: 0.9 });
  m.light(x, y + 0.6, z, 0xffc37a, 2.2 * s, 5, 0.14);
}

/** #227: a lick of flame that comes off somebody who burns. No light with it. */
export function emberOff(m: Matter, x: number, y: number, z: number): void {
  m.volumes.spawn({ sheet: 'burst', x, y, z, vx: rnd(-0.2, 0.2), vy: rnd(1.1, 1.8), vz: rnd(-0.2, 0.2), size: 0.13, grow: 0.34, life: 0.4, snap: 1.6, from: 0.1, to: 0.8, ramp: 'sun', smoke: 0x4a3a34, glow: 0.8 });
}

export function chips(m: Matter, x: number, y: number, z: number, n: number, speed: number, dx = 0, dz = 0, size = 0.14): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const v = speed * rnd(0.3, 1);
    m.flakes.spawn({ kind: 'stone', x, y, z, vx: Math.cos(a) * v * 0.6 + dx * speed, vz: Math.sin(a) * v * 0.6 + dz * speed, vy: v * rnd(0.6, 1.3), size: size * rnd(0.5, 1.6), life: rnd(1.1, 2.2), color: STONE });
  }
}

/** #100: a blow whose steel came through fire, water or ice brings some of it along. */
export function edgeCarried(m: Matter, edge: 'solar' | 'tide' | 'frost', x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  if (edge === 'solar') {
    m.fireBurst(x, y, z, 0.9);
    for (let i = 0; i < 4; i++) m.fireTrail(x - ux * i * 0.55, y - 0.1 * i, z - uz * i * 0.55, 0.5 - i * 0.07);
  } else if (edge === 'tide') {
    m.splash(x, y - 0.4, z, 1.1, ux * 4, uz * 4);
  } else {
    m.coldMist(x, z, 1.1, 5);
    // The cut freezes over: ice stands out of it, and rime on the ground under it.
    for (let i = 0; i < 7; i++) {
      const a = yaw + rnd(-1.3, 1.3);
      m.crystals.spawn({ x: x + Math.sin(a) * 0.3, y: y + rnd(-0.55, 0.35), z: z + Math.cos(a) * 0.3, dx: Math.sin(a), dy: rnd(-0.1, 0.8), dz: Math.cos(a), length: rnd(0.35, 0.8), width: rnd(0.14, 0.26), delay: rnd(0, 0.06), stand: rnd(1.1, 1.8) });
    }
    m.ground.stamp('ice', x, z, 1.3, 0.6);
    for (let i = 0; i < 12; i++) {
      const a = yaw + rnd(-1.1, 1.1);
      const v = rnd(2, 6.5);
      m.flakes.spawn({ kind: 'stone', x, y, z, vx: Math.sin(a) * v, vy: rnd(1.5, 5), vz: Math.cos(a) * v, size: rnd(0.06, 0.18), life: rnd(0.8, 1.5), color: 0xcfeefc });
    }
  }
}

/**
 * #105: what the steel picked up, seen going with it: from where `inPool` last
 * holds on the way from `from`, to the blade at `to`.
 */
export function edgeTaken(m: Matter, edge: 'solar' | 'tide' | 'frost', from: THREE.Vector3, to: THREE.Vector3, height: number, inPool: (x: number, z: number) => boolean): void {
  const len = Math.hypot(to.x - from.x, to.z - from.z);
  if (len < 0.5) return;
  const ux = (to.x - from.x) / len;
  const uz = (to.z - from.z) / len;
  let start = 0;
  for (let d = 0; d <= len; d += 0.5) if (inPool(from.x + ux * d, from.z + uz * d)) start = d;
  // It is drawn up out of the pool, not off its rim.
  start = Math.max(0, start - 2.6);
  const run = len - start;
  if (run < 0.8) return;
  const at = (d: number, out: THREE.Vector3): THREE.Vector3 => {
    const k = Math.min(1, d / 1.4);
    return out.set(from.x + ux * (start + d), from.y + ((to.y - from.y) * (start + d)) / len + 0.15 + (height - 0.15) * k, from.z + uz * (start + d));
  };
  const n = Math.min(26, Math.ceil(run / 0.3));
  const p = _pts[0];
  if (edge === 'tide') {
    for (let i = 0; i < 12; i++) at((run * i) / 11, _pts[i]);
    m.waterStream(_pts, 12, 0.3, 0.6, { run: 0.1, flat: 0.45, foam: 1.1 });
    for (let i = 0; i < 5; i++) {
      at((run * (i + 0.5)) / 5, p);
      m.water.spray(p.x, p.y, p.z, 14, { speed: 2.6, spread: 0.9, dx: ux, dy: 0.4, dz: uz, radius: 0.15 });
    }
    m.ground.line('wet', from.x + ux * start, from.z + uz * start, to.x, to.z, 0.55, 0.9);
    return;
  }
  for (let i = 0; i < n; i++) {
    at((run * (i + 0.5)) / n, p);
    if (edge === 'solar') {
      m.volumes.spawn({ sheet: 'jet', x: p.x, y: p.y, z: p.z, vx: ux * 5, vy: 0.5, vz: uz * 5, drag: 3, align: 'along', ax: ux, ay: 0, az: uz, size: rnd(0.9, 1.4), grow: rnd(1.6, 2.3), aspect: 0.5, life: rnd(0.4, 0.75), fadeOut: 0.6, fps: 60, ramp: 'fire', smoke: 0x3a2c24 });
      if (i % 3 === 0) m.fireTrail(p.x, p.y - 0.15, p.z, rnd(0.4, 0.65));
    } else {
      m.crystals.spawn({ x: p.x + rnd(-0.12, 0.12), y: p.y, z: p.z + rnd(-0.12, 0.12), dx: ux * 1.2 + rnd(-0.4, 0.4), dy: rnd(-0.2, 0.7), dz: uz * 1.2 + rnd(-0.4, 0.4), length: rnd(0.25, 0.6), width: rnd(0.08, 0.16), delay: (i / n) * 0.08, stand: rnd(0.25, 0.5) });
    }
  }
  if (edge === 'solar') m.ground.line('heat', from.x + ux * start, from.z + uz * start, to.x, to.z, 0.35, 0.8);
  else m.ground.line('ice', from.x + ux * start, from.z + uz * start, to.x, to.z, 0.5, 0.8);
}

/* ---- Flashcut -------------------------------------------------------------- */

/** The tell: a glint on the guard, and the dust round the feet drawn in under them. */
export function flashTell(m: Matter, hilt: THREE.Vector3, x: number, y: number, z: number, yaw: number): void {
  m.edges.blade({ x: hilt.x, y: hilt.y, z: hilt.z, yaw: yaw + 0.5, roll: 1.1, size: 0.42, grow: 0.16, life: 0.2, sweep: 0.45, color: 0xf2f6fa, edge: 1.3 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.3, 0.3);
    const r = rnd(1.5, 2.1);
    puff(m, x + Math.cos(a) * r, y + 0.12, z + Math.sin(a) * r, -Math.cos(a) * 5.5, 0.15, -Math.sin(a) * 5.5, 0.42, 0.42, 0.5, PALE_DUST);
  }
}

/** The dash: one hairline of steel through the air, and the ground's dust parted along it. */
export function flashLine(m: Matter, kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3): void {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  _pts[0].set(from.x + ux * 0.5, from.y + 1.02, from.z + uz * 0.5);
  _pts[1].set(to.x + ux * 0.9, to.y + 1.02, to.z + uz * 0.9);
  kit.ribbon('trail', _pts, 2, { width: 0.05, duration: 0.46, reveal: 0.26, erode: 0.5, taper: false, ...STEEL, intensity: 1.7 });
  const n = Math.round(len * 2);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const side = i % 2 ? 1 : -1;
    const x = from.x + dx * u;
    const z = from.z + dz * u;
    const y = from.y + (to.y - from.y) * u;
    const out = rnd(2.4, 5) * (0.6 + 0.4 * u);
    puff(m, x - uz * side * 0.25, y + 0.18, z + ux * side * 0.25, -uz * side * out + ux * 2.5, rnd(0.4, 1.3), ux * side * out + uz * 2.5, rnd(0.4, 0.6), rnd(0.7, 1.05), 0.9, i % 3 ? DUST : PALE_DUST, u * 0.1);
  }
  // Air dragged along behind the blade.
  for (let i = 0; i < 5; i++) {
    const u = (i + 0.6) / 5;
    m.volumes.spawn({ sheet: 'jet', x: from.x + dx * u, y: from.y + 1, z: from.z + dz * u, vx: ux * 9, vz: uz * 9, drag: 4, align: 'along', ax: ux, ay: 0, az: uz, size: 2.4, grow: 3.4, aspect: 0.14, life: 0.3, delay: u * 0.1, fadeOut: 0.6, heat: 0, smoke: AIR, opacity: 0.16, fps: 60 });
  }
}

/** What was passed opens: one long clean edge through the body, and dust falling from it. */
export function flashOpen(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, height: number, i: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const tilt = (i % 2 ? -1 : 1) * 0.42;
  const h = y + height * 0.56;
  const l = 1.5;
  _pts[0].set(x - ux * l, h - tilt * l * 0.5, z - uz * l);
  _pts[1].set(x + ux * l, h + tilt * l * 0.5, z + uz * l);
  kit.ribbon('trail', _pts, 2, { width: 0.13, duration: 0.34, reveal: 0.05, erode: 0.4, taper: true, ...STEEL, intensity: 2.2 });
  m.edges.blade({ x: x - ux * 1.4, y: h, z: z - uz * 1.4, yaw, roll: tilt, size: 1.6, grow: 2.1, life: 0.26, sweep: 0.3, color: 0xc6d6e2, edge: 0.45 });
  for (const side of [-1, 1]) puff(m, x, h - 0.2, z, -uz * side * 3 + ux, 0.6, ux * side * 3 + uz, 0.45, 0.6, 0.5, PALE_DUST);
}

/* ---- Stillwater ------------------------------------------------------------- */

const STILL_UP = new THREE.Vector3(0, 1, 0);

/** The stance: the air goes quiet. A thin skin of mist slides out along the ground and stops; a few leaves hang. */
export function stillwaterCalm(m: Matter, x: number, y: number, z: number, kit?: VfxKit, zone = 0): void {
  if (kit) for (let i = 0; i < 2; i++) kit.spawn('ring', { x, y: y + 0.08 + i * 0.02, z, normal: STILL_UP, from: 0.6, to: zone * (1 - i * 0.3), duration: 0.85, erode: 0.25, core: 0xffffff, mid: 0xc4dce8, edge: 0x7fa6bd, intensity: 0.9 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + rnd(-0.1, 0.1);
    m.volumes.spawn({ sheet: 'puff', x: x + Math.cos(a) * 0.7, y: y + 0.12, z: z + Math.sin(a) * 0.7, vx: Math.cos(a) * 5.5, vz: Math.sin(a) * 5.5, vy: 0, drag: 5, size: 0.8, grow: 1.7, life: 0.95, fadeIn: 0.15, fadeOut: 0.6, opacity: 0.17, snap: 1.2, from: 0.45, smoke: 0xb4c2c6, heat: 0 });
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.4, 0.4);
    const r = rnd(1, 1.9);
    m.flakes.spawn({ kind: 'reed', x: x + Math.cos(a) * r, y: y + rnd(0.5, 1.7), z: z + Math.sin(a) * r, vy: 0.75, size: rnd(0.26, 0.4), life: 1.1, color: pick(REEDS) });
  }
}

/** The answer: one level sheet of cut air from hip to horizon, and everything loose blown out along it. */
export function stillwaterCut(m: Matter, x: number, y: number, z: number, yaw: number, reach: number): void {
  m.edges.blade({ x, y: y + 1.08, z, yaw, roll: 0.05, size: 2.2, grow: 4.2, life: 0.4, sweep: 0.2, color: 0xc9d9e4, edge: 0.75 });
  m.edges.blade({ x, y: y + 1.05, z, yaw, roll: 0.05, size: 1.5, grow: 2.8, life: 0.26, sweep: 0.2, color: AIR, edge: 0.18 });
  stillCutSteel(m, x, y, z, yaw, reach);
  for (let i = 0; i < 16; i++) {
    const a = yaw + rnd(-0.75, 0.75);
    const d = rnd(1, 2.4);
    const v = rnd(5, 11);
    puff(m, x + Math.sin(a) * d, y + 0.15, z + Math.cos(a) * d, Math.sin(a) * v, rnd(0.2, 1), Math.cos(a) * v, rnd(0.45, 0.7), rnd(0.7, 1.1), 0.55, i % 2 ? DUST : PALE_DUST);
  }
  for (let i = 0; i < 12; i++) {
    const a = yaw + rnd(-0.6, 0.6);
    const v = rnd(5, 12);
    m.flakes.spawn({ kind: 'reed', x: x + Math.sin(a), y: y + rnd(0.7, 1.5), z: z + Math.cos(a), vx: Math.sin(a) * v, vy: rnd(0, 2.4), vz: Math.cos(a) * v, size: rnd(0.3, 0.5), life: rnd(1.2, 2.2), color: pick(REEDS) });
  }
}

/** A bolt cut out of the air: its two halves and a spark. */
export function boltCut(m: Matter, x: number, y: number, z: number, yaw: number): void {
  sparks(m, x, y, z, 0.8);
  for (let i = 0; i < 8; i++) {
    const a = yaw + (i % 2 ? 1 : -1) * rnd(0.6, 1.5);
    const v = rnd(2, 6);
    m.flakes.spawn({ kind: 'reed', x, y, z, vx: Math.sin(a) * v, vy: rnd(1, 4), vz: Math.cos(a) * v, size: rnd(0.12, 0.34), life: rnd(0.9, 1.6), color: 0x8a6a45 });
  }
}

/* ---- Falling Petal ------------------------------------------------------------ */

/** Where the leap comes down: petals running round the spot for as long as the hero is in the air. */
export function petalMark(m: Matter, x: number, z: number, radius: number, life: number): void {
  const n = 58;
  for (let i = 0; i < n; i++) {
    const inner = i % 3 === 0;
    m.flakes.spawn({
      kind: 'petal', x, y: 0, z, size: rnd(0.26, 0.4), life: life + rnd(0, 0.2), delay: (i / n) * 0.1, color: pick(PETALS),
      orbit: { x, z, r: (inner ? radius * 0.55 : radius * 0.92) + rnd(-0.08, 0.08), speed: inner ? -3.4 : 3.2, angle: (i / n) * TAU },
    });
  }
}

export function petalLeap(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd(-0.2, 0.2);
    puff(m, x, y + 0.15, z, Math.cos(a) * 3.6, 0.5, Math.sin(a) * 3.6, 0.45, 0.8, 0.55);
  }
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * TAU;
    m.flakes.spawn({ kind: 'petal', x, y: y + 0.3, z, vx: Math.cos(a) * 2, vy: rnd(3, 7), vz: Math.sin(a) * 2, size: rnd(0.14, 0.22), life: rnd(1, 1.7), color: pick(PETALS) });
  }
}

/** A few petals shed on the way over. */
export function petalTrail(m: Matter, x: number, y: number, z: number): void {
  m.flakes.spawn({ kind: 'petal', x: x + rnd(-0.4, 0.4), y: y + rnd(0.3, 1.6), z: z + rnd(-0.4, 0.4), vx: rnd(-0.6, 0.6), vz: rnd(-0.6, 0.6), size: rnd(0.14, 0.22), life: rnd(1.1, 1.9), color: pick(PETALS) });
}

/** Down: an upright edge, the ground jumping under it, and petals thrown up to fall again. */
export function petalLand(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.edges.blade({ x: x - ux * 0.3, y: y + 1.25, z: z - uz * 0.3, yaw, roll: Math.PI / 2, size: 1.8, grow: 2.5, life: 0.32, sweep: 0.22, color: 0xf3cbd6, edge: 0.7 });
  petalSteel(m, x, y, z, yaw);
  m.dustRing(x + ux * 1.4, y, z + uz * 1.4, 0.9, DUST, 10, 1);
  // Some come down on the cut and lie there.
  for (let i = 0; i < 14; i++) {
    const u = rnd(0.6, 3.6);
    const side = rnd(-0.35, 0.35);
    m.flakes.spawn({ kind: 'petal', x: x + ux * u - uz * side, y: y + rnd(0.5, 1.6), z: z + uz * u + ux * side, vx: rnd(-0.3, 0.3), vy: rnd(0, 0.8), vz: rnd(-0.3, 0.3), size: rnd(0.2, 0.34), life: rnd(3.2, 4.6), color: pick(PETALS) });
  }
  for (let i = 0; i < 8; i++) {
    const u = 0.4 + i * 0.38;
    const side = i % 2 ? 1 : -1;
    puff(m, x + ux * u, y + 0.15, z + uz * u, -uz * side * 3.4, rnd(0.8, 1.8), ux * side * 3.4, 0.4, 0.8, 0.55, PALE_DUST, i * 0.006);
  }
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * TAU;
    const v = rnd(1.5, 6.5);
    m.flakes.spawn({ kind: 'petal', x: x + ux * 1.2, y: y + 0.25, z: z + uz * 1.2, vx: Math.cos(a) * v + ux * 1.5, vy: rnd(1.5, 7), vz: Math.sin(a) * v + uz * 1.5, size: rnd(0.2, 0.36), life: rnd(1.4, 2.8), color: pick(PETALS) });
  }
}

/* ---- Reed Storm ---------------------------------------------------------------- */

/** One cut of the flurry: an edge of air, and the reeds it takes with it. */
export function reedCut(m: Matter, x: number, y: number, z: number, yaw: number, roll: number, range: number, i: number): void {
  const turn = yaw + (i % 2 ? 0.16 : -0.16);
  m.edges.blade({ x, y: y + 1.1 + (i % 3) * 0.08, z, yaw: turn, roll, size: range * 0.36, grow: range * 0.66, life: 0.19, sweep: 0.42, color: 0xd8dfc0, edge: 0.34 });
  reedSteel(m, x, y, z, yaw, roll, range, i);
  const across = i % 2 ? 1 : -1;
  for (let k = 0; k < 6; k++) {
    const a = yaw + rnd(-0.5, 0.5);
    const d = rnd(1.2, range * 0.8);
    m.flakes.spawn({
      kind: 'reed', x: x + Math.sin(a) * d, y: y + rnd(0.3, 1.7), z: z + Math.cos(a) * d, vx: Math.sin(a) * 3.5 - Math.cos(yaw) * across * rnd(2, 6), vy: rnd(0.8, 3.4), vz: Math.cos(a) * 3.5 + Math.sin(yaw) * across * rnd(2, 6),
      size: rnd(0.4, 0.85), life: rnd(0.9, 1.7), color: pick(REEDS),
    });
  }
  const a = yaw + rnd(-0.4, 0.4);
  puff(m, x + Math.sin(a) * range * 0.6, y + 0.15, z + Math.cos(a) * range * 0.6, Math.sin(a) * 3, 0.4, Math.cos(a) * 3, 0.42, 0.6, 0.4);
}

/** The last one: a wide sheet of wind that empties the cone. */
export function reedLast(m: Matter, x: number, y: number, z: number, yaw: number, range: number): void {
  reedLastSteel(m, x, y, z, yaw, range);
  m.edges.blade({ x, y: y + 1, z, yaw, roll: 0.06, size: range * 0.5, grow: range * 1.05, life: 0.4, sweep: 0.25, color: 0xdde2c4, edge: 0.6 });
  m.edges.blade({ x, y: y + 0.7, z, yaw, roll: -0.08, size: range * 0.35, grow: range * 0.85, life: 0.34, sweep: 0.3, delay: 0.03, color: AIR, edge: 0.15 });
  for (let i = 0; i < 20; i++) {
    const a = yaw + rnd(-0.75, 0.75);
    const v = rnd(6, 13);
    puff(m, x + Math.sin(a) * 1.6, y + rnd(0.1, 0.5), z + Math.cos(a) * 1.6, Math.sin(a) * v, rnd(0.3, 1.6), Math.cos(a) * v, rnd(0.5, 0.8), rnd(0.8, 1.2), 0.58, i % 3 ? DUST : PALE_DUST);
  }
  for (let i = 0; i < 26; i++) {
    const a = yaw + rnd(-0.7, 0.7);
    const v = rnd(5, 14);
    m.flakes.spawn({ kind: 'reed', x: x + Math.sin(a) * 1.5, y: y + rnd(0.2, 1.8), z: z + Math.cos(a) * 1.5, vx: Math.sin(a) * v, vy: rnd(0.5, 4.5), vz: Math.cos(a) * v, size: rnd(0.4, 0.85), life: rnd(1.2, 2.4), color: pick(REEDS) });
  }
}

/* ---- Shield Rush ----------------------------------------------------------------- */

/** One beat of the charge (every ~0.035 s): dust ploughed to both sides, air pressed up before the shield. */
export function rushWake(m: Matter, x: number, y: number, z: number, yaw: number, shield: boolean, beat: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (const side of [-1, 1]) {
    const v = rnd(3, 5.5);
    puff(m, x + ux * 0.5 - uz * side * 0.35, y + 0.18, z + uz * 0.5 + ux * side * 0.35, -uz * side * v + ux * 2, rnd(0.7, 2), ux * side * v + uz * 2, rnd(0.5, 0.75), rnd(0.8, 1.2), 0.66, DUST);
  }
  if (beat % 2 === 0) chips(m, x + ux * 0.3, y + 0.1, z + uz * 0.3, 1, 3.5, -ux * 0.4, -uz * 0.4, 0.09);
  if (shield && beat % 3 === 0) m.edges.blade({ x: x - ux * 0.35, y: y + 1.05, z: z - uz * 0.35, yaw, roll: beat % 2 ? 0.5 : -0.5, size: 1.35, grow: 1.75, life: 0.15, speed: 15, color: 0xd9c9a4, edge: 0.2 });
}

/** The shield meets a body or a wall. */
export function rushSlam(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, wall: boolean): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  rushSlamSteel(m, x, y, z, yaw, wall);
  m.dustRing(x, y, z, wall ? 1.7 : 1.05, DUST, wall ? 13 : 8, wall ? 1.7 : 1.1);
  for (let i = 0; i < 3; i++) m.edges.blade({ x: x - ux, y: y + 1.1, z: z - uz, yaw, roll: -1.05 + i * 1.05, size: 1.1, grow: wall ? 2.8 : 2.1, life: 0.26, color: 0xe2cfa6, edge: 0.3 });
  chips(m, x, y + (wall ? 1.2 : 0.4), z, wall ? 22 : 8, wall ? 7 : 4.5, -ux * 0.35, -uz * 0.35, wall ? 0.17 : 0.11);
  if (wall) kit.distort(x, y + 1.1, z, 0.35);
}

/** A shot breaks on the shield (or on Oath's guard). */
export function shieldBlock(m: Matter, x: number, y: number, z: number, yaw: number): void {
  shieldRing(m, x, y, z, yaw);
  m.edges.blade({ x: x - Math.sin(yaw) * 0.7, y, z: z - Math.cos(yaw) * 0.7, yaw, roll: 0.9, size: 0.7, grow: 1.4, life: 0.2, color: 0xe2cfa6, edge: 0.5 });
  for (let i = 0; i < 6; i++) {
    const a = yaw + rnd(-1.4, 1.4);
    m.flakes.spawn({ kind: 'reed', x, y, z, vx: Math.sin(a) * rnd(2, 5), vy: rnd(1.5, 4.5), vz: Math.cos(a) * rnd(2, 5), size: rnd(0.12, 0.3), life: rnd(0.8, 1.4), color: 0x8a6a45 });
  }
}

/* ---- Oath's Answer ------------------------------------------------------------------ */

/** Feet driven into the ground. */
export function oathPlant(m: Matter, x: number, y: number, z: number): void {
  m.dustRing(x, y, z, 0.8, DUST, 9, 1);
  chips(m, x, y + 0.1, z, 6, 3, 0, 0, 0.08);
}

/** A blow taken: it goes through the shield into the ground behind, and leaves its heat in the steel. */
export function oathTake(m: Matter, x: number, y: number, z: number, yaw: number, filled: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  shieldBlock(m, x + ux * 0.6, y + 1.15, z + uz * 0.6, yaw);
  for (let i = 0; i < 9; i++) {
    const a = yaw + Math.PI + rnd(-0.9, 0.9);
    puff(m, x, y + 0.15, z, Math.sin(a) * rnd(3, 6), rnd(0.3, 1.2), Math.cos(a) * rnd(3, 6), 0.55, 0.9, 0.6);
  }
  m.light(x + ux * 0.4, y + 1.2, z + uz * 0.4, 0xffb45e, 2.5 + filled * 5, 7, 0.8, 0.15);
}

/** The strike: weight by how much was held (0–1). */
export function oathStrike(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, range: number, filled: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = 0.75 + filled * 0.45;
  m.edges.blade({ x, y: y + 1.05, z, yaw, roll: 0.62, size: range * 0.6 * s, grow: range * s, life: 0.36, sweep: 0.26, color: WARM, edge: 0.4 + filled * 0.5 });
  if (filled > 0.15) m.edges.blade({ x, y: y + 1, z, yaw: yaw + 0.06, roll: 0.66, size: range * 0.4 * s, grow: range * 0.8 * s, life: 0.3, sweep: 0.3, delay: 0.02, color: 0xffc070, edge: 0.3 });
  oathSteel(m, x, y, z, yaw, range, filled);
  const n = Math.round(9 + filled * 14);
  for (let i = 0; i < n; i++) {
    const a = yaw + rnd(-0.8, 0.8);
    const v = rnd(3, 7) * (0.8 + filled * 0.8);
    puff(m, x + ux * 1.8, y + 0.2, z + uz * 1.8, Math.sin(a) * v, rnd(0.4, 2.2), Math.cos(a) * v, rnd(0.5, 0.8), rnd(0.8, 1.3), 0.62);
  }
  chips(m, x + ux * 2.4, y + 0.15, z + uz * 2.4, Math.round(5 + filled * 16), 4.5 + filled * 4, ux * 0.3, uz * 0.3, 0.13);
  if (filled > 0.15) kit.distort(x + ux * 2.4, y + 0.9, z + uz * 2.4, 0.2 + filled * 0.4);
}

/* ---- Sunder ------------------------------------------------------------------------- */

/** The blade at the top: grit lifts off the ground round the feet. */
export function sunderHeave(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd(-0.2, 0.2);
    const r = rnd(0.7, 1.4);
    puff(m, x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, -Math.cos(a) * 0.6, rnd(1.2, 2.4), -Math.sin(a) * 0.6, 0.35, 0.8, 0.42);
    m.flakes.spawn({ kind: 'stone', x: x + Math.cos(a) * r, y: y + 0.06, z: z + Math.sin(a) * r, vy: rnd(3.4, 4.8), size: rnd(0.05, 0.1), life: 0.7, color: STONE });
  }
}

/** The split passes a point `u` (0–1) of its line: slabs levered up on both sides, stone and dust thrown. */
export function sunderBreak(m: Matter, x: number, y: number, z: number, yaw: number, u: number, first: boolean): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const grow = 0.75 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.25 + u * 0.8));
  for (const side of [-1, 1]) {
    const sx = -uz * side;
    const sz = ux * side;
    const along = rnd(-0.35, 0.35);
    const out = rnd(0.42, 0.62);
    m.flakes.slab({ x: x + sx * out + ux * along, z: z + sz * out + uz * along, dx: sx * 0.92 + ux * 0.4, dz: sz * 0.92 + uz * 0.4, lean: rnd(0.5, 0.8), height: grow * rnd(1.15, 1.7), width: grow * rnd(0.6, 0.85), stand: rnd(1.5, 2.1), color: STONE });
    if (Math.random() < 0.7) m.flakes.slab({ x: x + sx * (out + 0.6) - ux * along, z: z + sz * (out + 0.6) - uz * along, dx: sx, dz: sz, lean: rnd(0.8, 1.15), height: grow * rnd(0.55, 0.9), width: grow * rnd(0.4, 0.6), delay: 0.03, stand: rnd(1.2, 1.7), color: STONE });
    const v = rnd(2.5, 5);
    puff(m, x + sx * 0.4, y + 0.3, z + sz * 0.4, sx * v + ux * 2, rnd(2, 5), sz * v + uz * 2, rnd(0.7, 1), rnd(1.1, 1.7), 0.72, 0xa58c68);
  }
  chips(m, x, y + 0.2, z, 6, 7.5, ux * 0.25, uz * 0.25, 0.17);
  m.volumes.spawn({ sheet: 'puff', x, y: y + 0.6, z, vx: ux * 1.5, vz: uz * 1.5, vy: rnd(3.5, 5.5), drag: 2.4, size: 0.8, grow: rnd(2, 2.8), life: rnd(1.3, 1.9), snap: 1.6, from: 0.08, fadeOut: 0.65, opacity: 0.66, smoke: 0xb39b76, heat: 0 });
  sunderSteel(m, x, y, z, yaw, first);
  if (!first) return;
  m.edges.blade({ x: x - ux * 1.4, y: y + 1.2, z: z - uz * 1.4, yaw, roll: Math.PI / 2, size: 2, grow: 2.7, life: 0.3, sweep: 0.2, color: 0xe6d6b4, edge: 0.6 });
  m.dustRing(x, y, z, 1.5, 0xa58c68, 12, 1.6);
}

/* ---- Rallying Light -------------------------------------------------------------------- */

/** Flecks of daylight. */
const GOLD = [0xffc248, 0xffe08c, 0xf5a93a] as const;

/** The raised blade takes the sun: a glint runs up it, and flecks of light come down round the hero. */
export function rallyRise(m: Matter, tip: THREE.Vector3, x: number, y: number, z: number): void {
  for (const roll of [0.4, 2]) m.edges.blade({ x: tip.x, y: tip.y - 0.25, z: tip.z, yaw: roll, roll: Math.PI / 2, size: 0.25, grow: 0.95, life: 0.32, sweep: 0.4, color: WARM, edge: 1 });
  m.light(tip.x, tip.y + 0.4, tip.z, 0xffd58a, 9, 14, 1.1);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + rnd(-0.2, 0.2);
    puff(m, x + Math.cos(a) * 0.9, y + 0.15, z + Math.sin(a) * 0.9, Math.cos(a) * 3.2, rnd(0.4, 1), Math.sin(a) * 3.2, 0.5, 1, 0.5, 0xb99a5e);
  }
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * TAU;
    const v = rnd(0.8, 3.2);
    m.flakes.spawn({ kind: 'petal', x: tip.x, y: tip.y - rnd(0, 0.5), z: tip.z, vx: Math.cos(a) * v, vy: rnd(0.5, 3.4), vz: Math.sin(a) * v, size: rnd(0.07, 0.15), life: rnd(1.3, 2.4), color: pick(GOLD) });
  }
}

/** While it lasts: a little daylight clinging to the blade. */
export function rallyGleam(m: Matter, tip: THREE.Vector3, grip: THREE.Vector3): void {
  const u = rnd(0.15, 1);
  m.flakes.spawn({ kind: 'petal', x: grip.x + (tip.x - grip.x) * u, y: grip.y + (tip.y - grip.y) * u, z: grip.z + (tip.z - grip.z) * u, vx: rnd(-0.4, 0.4), vy: rnd(0.2, 1), vz: rnd(-0.4, 0.4), size: rnd(0.05, 0.1), life: rnd(0.7, 1.3), color: pick(GOLD) });
}

/** A blow landed under it: the light closes round the hero for a moment. */
export function rallyGain(m: Matter, x: number, y: number, z: number, yaw: number): void {
  for (const side of [-1, 1]) m.edges.blade({ x, y: y + 1, z, yaw: yaw + side * 1.5, roll: side * 0.35, size: 0.7, grow: 0.95, life: 0.32, sweep: 0.4, color: WARM, edge: 0.35 });
}
