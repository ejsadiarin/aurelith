import type * as THREE from 'three';
import type { EdgeElement } from '../../../combat/elements/table';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { chips, puff, sparks } from './bladeArts';
import { breakerBite, breakerSteel } from './steelArts';

/**
 * The Stone set as matter (#101): dust, soil, chips and slabs round rock that is
 * really there (`coverMesh.ts`, raised by `StoneArts`). Nothing here glows
 * unless it burns.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const DUST = 0xa58c68;
const SOIL = 0x86694a;
const ROCK = 0xa89070;

/* ---- Upheaval ------------------------------------------------------------- */

/** The tell: the ground heaves in a ring where the pillar will come, grit jumping on it. Call it a few times over the tell; `u` 0–1. */
export function upheavalBulge(m: Matter, x: number, y: number, z: number, r: number, u: number): void {
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + u * 2.4 + rnd(-0.2, 0.2);
    const sx = Math.cos(a);
    const sz = Math.sin(a);
    m.flakes.slab({ x: x + sx * r * 0.86, z: z + sz * r * 0.86, dx: sx, dz: sz, lean: 1.12 - u * 0.3, height: rnd(0.45, 0.7) * (0.6 + u * 0.6), width: rnd(0.4, 0.62), stand: 0.5, color: i % 2 ? SOIL : ROCK });
    puff(m, x + sx * r * 0.7, y + 0.1, z + sz * r * 0.7, sx * 1.1, rnd(0.6, 1.5) * (0.5 + u), sz * 1.1, 0.4, 0.8, 0.5, DUST);
  }
  chips(m, x, y + 0.08, z, 4, 2.4 + u * 2.2, 0, 0, 0.09);
}

/** The pillar bursts out: a collar of slabs, soil thrown high and dust rolling off. */
export function upheavalRise(m: Matter, kit: VfxKit, x: number, y: number, z: number, r: number, height: number): void {
  m.dustRing(x, y, z, r * 1.25, DUST, 14, 1.9);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU + rnd(-0.15, 0.15);
    const sx = Math.cos(a);
    const sz = Math.sin(a);
    m.flakes.slab({ x: x + sx * r * rnd(0.8, 1.05), z: z + sz * r * rnd(0.8, 1.05), dx: sx, dz: sz, lean: rnd(0.5, 0.95), height: rnd(0.8, 1.5), width: rnd(0.45, 0.8), stand: rnd(1.6, 2.6), color: i % 3 ? ROCK : SOIL });
    // Dust dragged up the sides.
    m.volumes.spawn({ sheet: 'puff', x: x + sx * r * 0.75, y: y + 0.3, z: z + sz * r * 0.75, vx: sx * 1.2, vy: rnd(5, 9), vz: sz * 1.2, drag: 3, size: 0.7, grow: rnd(1.5, 2.2), life: rnd(1.1, 1.8), snap: 1.6, from: 0.08, fadeOut: 0.65, opacity: 0.6, smoke: DUST, heat: 0 });
  }
  chips(m, x, y + height * 0.5, z, 20, 7.5, 0, 0, 0.2);
  kit.distort(x, y + 1, z, 0.3);
}

/** A wall is pushed further up: soil falls from the length of it. */
export function wallLifted(m: Matter, x: number, y: number, z: number, height: number, half: number): void {
  for (let i = 0; i < 3; i++) puff(m, x + rnd(-half, half), y + rnd(0, 0.4), z + rnd(-half, half), rnd(-2, 2), rnd(1.5, 4), rnd(-2, 2), 0.8, 1.4, 0.6, DUST);
  chips(m, x, y + height * 0.7, z, 4, 3.5, 0, 0, 0.13);
}

/* ---- Boulder -------------------------------------------------------------- */

/** The rock leaves the ground: turf torn up round the hole, soil still falling off it. */
export function boulderTear(m: Matter, x: number, y: number, z: number, big: boolean): void {
  const r = big ? 1.1 : 0.8;
  m.dustRing(x, y, z, r, DUST, 9, 1.4);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.2, 0.2);
    m.flakes.slab({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, dx: Math.cos(a), dz: Math.sin(a), lean: rnd(0.7, 1.1), height: rnd(0.4, 0.75), width: rnd(0.3, 0.5), stand: rnd(1.2, 1.9), color: i % 2 ? SOIL : ROCK });
  }
  chips(m, x, y + 0.2, z, 12, 5, 0, 0, 0.12);
}

/** What it sheds: soil while it is lifted and flies, or what it has taken up on the way. */
export function boulderShed(m: Matter, x: number, y: number, z: number, size: number, edge: EdgeElement | null, vx: number, vz: number): void {
  if (edge === 'solar') {
    m.fireTrail(x, y, z, size * 2.1);
    if (Math.random() < 0.5) m.fireTrail(x - vx * 0.02, y, z - vz * 0.02, size * 1.5);
    return;
  }
  if (edge === 'tide') m.water.spray(x, y, z, 9, { speed: 1.6, spread: 0.9, size: 0.07, radius: size * 0.8 });
  else if (edge === 'frost') chipsOfIce(m, x, y, z, 2, 1.6, 0, 0);
  puff(m, x + rnd(-0.2, 0.2), y - size * 0.4, z + rnd(-0.2, 0.2), vx * 0.12, -0.4, vz * 0.12, size * 0.6, 0.7, 0.42, DUST);
  if (Math.random() < 0.6) m.flakes.spawn({ kind: 'stone', x, y: y - size * 0.6, z, vx: vx * 0.3 + rnd(-0.6, 0.6), vy: rnd(-0.5, 0.8), vz: vz * 0.3 + rnd(-0.6, 0.6), size: rnd(0.05, 0.13), life: rnd(0.8, 1.4), color: SOIL });
}

function chipsOfIce(m: Matter, x: number, y: number, z: number, n: number, speed: number, dx: number, dz: number): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    m.flakes.spawn({ kind: 'stone', x, y, z, vx: Math.cos(a) * speed * 0.5 + dx * speed, vy: rnd(0.3, 0.9) * speed * 0.6, vz: Math.sin(a) * speed * 0.5 + dz * speed, size: rnd(0.08, 0.24), life: rnd(0.9, 1.7), color: 0xcfeefc });
  }
}

/** It breaks on what it hits. */
export function boulderCrash(m: Matter, kit: VfxKit, x: number, y: number, z: number, size: number, edge: EdgeElement | null, ux: number, uz: number): void {
  const s = size / 0.62;
  m.dustRing(x, y, z, 1.5 * s, DUST, 14, 1.7);
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * TAU;
    puff(m, x, y + 0.4, z, Math.cos(a) * rnd(2, 5) + ux * 3, rnd(1.5, 5), Math.sin(a) * rnd(2, 5) + uz * 3, 0.8 * s, 1.5, 0.75, DUST);
  }
  chips(m, x, y + 0.4, z, Math.round(22 * s), 8, ux * 0.45, uz * 0.45, 0.22 * s);
  if (edge === 'solar') m.fireBurst(x, y + 0.2, z, 1.35 * s);
  else if (edge === 'tide') m.splash(x, y, z, 1.9 * s, ux * 3, uz * 3);
  else if (edge === 'frost') {
    chipsOfIce(m, x, y + 0.5, z, 20, 7, ux * 0.4, uz * 0.4);
    m.coldMist(x, z, 2 * s, 7);
  } else sparks(m, x, y + 0.4, z, 0.8);
  kit.distort(x, y + 0.6, z, 0.35 * s);
}

/* ---- Faultline ------------------------------------------------------------ */

/** The split passes a point of its line (`u` 0–1): the ridge comes up through dust, the ground peeling back on both sides. */
export function faultlineBreak(m: Matter, x: number, y: number, z: number, yaw: number, u: number, first: boolean): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = 0.8 + u * 0.5;
  for (const side of [-1, 1]) {
    const sx = -uz * side;
    const sz = ux * side;
    m.flakes.slab({ x: x + sx * 0.75 * s, z: z + sz * 0.75 * s, dx: sx * 0.9 + ux * 0.45, dz: sz * 0.9 + uz * 0.45, lean: rnd(0.7, 1.05), height: s * rnd(0.7, 1.15), width: s * rnd(0.5, 0.75), stand: rnd(1.6, 2.4), color: side > 0 ? ROCK : SOIL });
    const v = rnd(2.6, 5) * s;
    puff(m, x + sx * 0.5, y + 0.25, z + sz * 0.5, sx * v + ux * 3, rnd(1.5, 4), sz * v + uz * 3, rnd(0.7, 1) * s, rnd(1.1, 1.8), 0.72, DUST);
  }
  chips(m, x, y + 0.5 * s, z, 7, 7 * s, ux * 0.35, uz * 0.35, 0.18);
  m.volumes.spawn({ sheet: 'puff', x, y: y + 0.7, z, vx: ux * 3, vz: uz * 3, vy: rnd(3, 5) * s, drag: 2.6, size: 0.8, grow: rnd(1.9, 2.7) * s, life: rnd(1.2, 1.8), snap: 1.6, from: 0.08, fadeOut: 0.65, opacity: 0.62, smoke: 0xb39b76, heat: 0 });
  if (!first) return;
  m.edges.blade({ x: x - ux * 1.5, y: y + 1.2, z: z - uz * 1.5, yaw, roll: Math.PI / 2, size: 2.3, grow: 3, life: 0.3, sweep: 0.2, color: 0xe6d6b4, edge: 0.6 });
  m.dustRing(x, y, z, 1.7, DUST, 13, 1.7);
  sparks(m, x, y + 0.3, z, 1.3);
}

/* ---- Stonebreaker --------------------------------------------------------- */

/** The blow: a level edge of moved air and what the ground gives up under it. */
export function breakerBlow(m: Matter, x: number, y: number, z: number, yaw: number, range: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  breakerSteel(m, x, y, z, yaw, range);
  m.edges.blade({ x, y: y + 1.05, z, yaw, roll: 0.08, size: range * 0.55, grow: range * 0.95, life: 0.32, sweep: 0.24, color: 0xe2d2b0, edge: 0.6 });
  for (let i = 0; i < 12; i++) {
    const a = yaw + rnd(-0.75, 0.75);
    const v = rnd(3, 7);
    puff(m, x + ux * 1.6, y + 0.2, z + uz * 1.6, Math.sin(a) * v, rnd(0.4, 2), Math.cos(a) * v, rnd(0.5, 0.75), 1, 0.6, DUST);
  }
  chips(m, x + ux * 2, y + 0.2, z + uz * 2, 8, 5, ux * 0.5, uz * 0.5, 0.11);
}

/** Raised stone bursts and its pieces fly on along `yaw`. */
export function breakerBurst(m: Matter, kit: VfxKit, at: THREE.Vector3, yaw: number, blocks: number, reach: number, speed: number, edge: EdgeElement | null): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const n = Math.min(34, 14 + blocks * 5);
  for (let i = 0; i < n; i++) {
    const a = yaw + rnd(-0.16, 0.16);
    const v = speed * rnd(0.6, 1.05);
    const side = rnd(-1.6, 1.6);
    m.flakes.spawn({
      kind: 'stone', x: at.x - uz * side, y: at.y + rnd(0.5, 2.1), z: at.z + ux * side, vx: Math.sin(a) * v, vy: rnd(0.5, 4), vz: Math.cos(a) * v,
      size: rnd(0.16, 0.5), life: rnd(1.4, 2.4), color: edge === 'frost' ? 0xcfeefc : i % 4 ? ROCK : SOIL,
    });
  }
  for (let i = 0; i < 16; i++) {
    const v = rnd(5, speed * 0.6);
    const side = rnd(-1.7, 1.7);
    puff(m, at.x - uz * side, at.y + rnd(0.3, 1.8), at.z + ux * side, ux * v + rnd(-1.5, 1.5), rnd(0.2, 2), uz * v + rnd(-1.5, 1.5), rnd(0.8, 1.2), 1.4, 0.7, edge === 'frost' ? 0xc4dbe8 : DUST);
  }
  m.dustRing(at.x, at.y, at.z, 1.5, DUST, 11, 1.6);
  breakerBite(m, at.x, at.y, at.z, yaw);
  if (edge === 'solar') for (let i = 0; i < 8; i++) m.fireTrail(at.x + ux * reach * (i / 8), at.y + 1.2 - i * 0.08, at.z + uz * reach * (i / 8), 0.7);
  kit.distort(at.x, at.y + 1.1, at.z, 0.5);
}
