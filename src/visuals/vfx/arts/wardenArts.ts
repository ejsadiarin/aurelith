import * as THREE from 'three';
import type { Mark } from '../../../game/ai/warden';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { chips, puff, sparks } from './bladeArts';
import { cinderErupt, cinderSlam, tongue } from './fireAxeArts';

/**
 * What the Hollow Warden does to the air and the floor (#152): sweeps that
 * drag a gale along, a blade that opens the ground, fire that stands in walls
 * and rings. Big shapes, few of them: the figures must stay readable.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const ASH = 0x54483f;
/** The Court's own stone. */
const SLAB = 0x5e4640;
const BURNT = 0x3c2c2c;
const N = 14;
const _pts = Array.from({ length: N }, () => new THREE.Vector3());
type Ground = (x: number, z: number) => number;

/** A sweep: rings of torn air run round with the blade and out past it, the dust of the floor after them. */
export function wardenGale(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, reach: number, way: 1 | -1): void {
  for (let k = 0; k < 9; k++) {
    const r = reach * rnd(0.55, 1.2);
    const h = y + rnd(0.5, 4.6);
    const start = yaw - way * rnd(1.5, 2.1);
    const arc = way * rnd(2.4, 3.6);
    const climb = rnd(-0.4, 1.4);
    for (let i = 0; i < N; i++) {
      const v = i / (N - 1);
      const a = start + arc * v;
      const out = r * (1 + 0.26 * v * v);
      _pts[i].set(x + Math.sin(a) * out, h + climb * v * v, z + Math.cos(a) * out);
    }
    kit.ribbon('trail', _pts, N, { width: rnd(0.12, 0.34), duration: rnd(0.45, 0.75), delay: k * 0.016, reveal: 0.45, erode: 0.6, core: 0xfff4e8, mid: 0xd8c4b4, edge: 0x6a5a54, intensity: 1, opacity: 0.6 });
  }
  for (let i = 0; i < 15; i++) {
    const a = yaw - way * 1.6 + way * 3.2 * (i / 14);
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const r = reach * rnd(0.55, 0.95);
    // Thrown along the sweep, and outward.
    puff(m, x + sx * r, y + 0.25, z + sz * r, sx * rnd(4, 9) + sz * way * rnd(4, 8), rnd(0.8, 2.6), sz * rnd(4, 9) - sx * way * rnd(4, 8), 1.3, 1.7, 0.75, ASH);
    if (i % 3 === 0) m.volumes.spawn({ sheet: 'jet', x: x + sx * r, y: y + 2.4, z: z + sz * r, vx: sz * way * 12 + sx * 4, vz: -sx * way * 12 + sz * 4, vy: 0.4, drag: 3, align: 'along', ax: sz * way, ay: 0, az: -sx * way, size: rnd(1.6, 2.4), grow: rnd(3.4, 4.6), aspect: 0.5, life: rnd(0.4, 0.6), delay: i * 0.006, fadeOut: 0.6, fps: 52, ramp: 'fire', smoke: 0x33281f });
  }
  // A crescent of fire comes off the edge and flies on, past where the iron stops.
  for (let i = 0; i < 13; i++) {
    const v = i / 12;
    const a = yaw - way * 1.35 + way * 2.7 * v;
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const mid = 1 - Math.abs(v - 0.5) * 1.1;
    m.volumes.spawn({ sheet: 'jet', x: x + sx * reach * 0.82, y: y + 1.5 + 0.7 * v, z: z + sz * reach * 0.82, vx: sx * 13 + sz * way * 5, vz: sz * 13 - sx * way * 5, vy: 0.5, drag: 1.7, align: 'along', ax: sz * way, ay: 0.06, az: -sx * way, size: 1.5 + mid, grow: 2.6 + 2.2 * mid, aspect: 0.42, life: rnd(0.45, 0.65), delay: v * 0.09, fadeOut: 0.55, fps: 50, ramp: 'fire', smoke: 0x33281f });
  }
  // The edge itself: a white-hot line inside red, laid through the air twice.
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < N; i++) {
      const v = i / (N - 1);
      const a = yaw - way * 1.75 + way * 3.4 * v;
      const r = reach * (0.86 + k * 0.11);
      _pts[i].set(x + Math.sin(a) * r, y + 1.9 + k * 0.35 + 0.8 * Math.sin(v * Math.PI), z + Math.cos(a) * r);
    }
    kit.ribbon('trail', _pts, N, { width: 0.75 - k * 0.2, duration: 0.42 + k * 0.1, delay: k * 0.03, reveal: 0.32, erode: 0.7, core: 0xfff0cc, mid: 0xff7a2a, edge: 0x8a1408, intensity: 1.9 - k * 0.4, opacity: 0.85 });
  }
  // Under it the floor is scored, and glows a while.
  for (let i = 0; i < 9; i++) {
    const a0 = yaw - way * 1.3 + way * 0.29 * i;
    const a1 = a0 + way * 0.31;
    const r = reach * (0.74 + 0.05 * Math.sin(i * 2.3));
    m.ground.line('heat', x + Math.sin(a0) * r, z + Math.cos(a0) * r, x + Math.sin(a1) * r, z + Math.cos(a1) * r, 0.32, 1);
    if (i % 2 === 0) {
      sparks(m, x + Math.sin(a0) * r, y + 0.35, z + Math.cos(a0) * r, 1.5);
      chips(m, x + Math.sin(a0) * r, y + 0.2, z + Math.cos(a0) * r, 3, 8, Math.cos(a0) * way * 0.8, -Math.sin(a0) * way * 0.8, 0.1);
    }
  }
  m.light(x + Math.sin(yaw) * 4, y + 2.6, z + Math.cos(yaw) * 4, 0xff7a34, 30, 20, 0.5, 0.3);
  kit.distort(x + Math.sin(yaw) * 5, y + 1.5, z + Math.cos(yaw) * 5, 0.7);
}

/** The blade comes down flat: the floor jumps along its whole length. */
export function wardenSlam(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, ground: Ground): void {
  const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
  cinderSlam(m, kit, x, y, z, 4.6, ground, SLAB, BURNT);
  for (let d = -5; d <= 6; d += 1.6) {
    const px = x + ux * d;
    const pz = z + uz * d;
    for (const s of [-1, 1]) {
      m.flakes.slab({ x: px + uz * s * 0.9, z: pz - ux * s * 0.9, dx: uz * s, dz: -ux * s, lean: rnd(0.6, 1.05), height: rnd(0.9, 2), width: rnd(0.8, 1.5), delay: Math.abs(d) * 0.012, stand: rnd(1.6, 2.6), color: d % 2 ? SLAB : BURNT });
      puff(m, px + uz * s, y + 0.3, pz - ux * s, uz * s * rnd(8, 13), rnd(0.8, 2.8), -ux * s * rnd(8, 13), 1.3, 1.9, 0.85, ASH);
    }
  }
  m.ground.line('heat', x - ux * 6, z - uz * 6, x + ux * 7, z + uz * 7, 0.8, 1);
  chips(m, x, y + 0.4, z, 34, 12, ux * 2, uz * 2, 0.3);
  sparks(m, x, y + 0.5, z, 2.2);
  kit.distort(x, y + 1, z, 1);
}

/** A mark goes off: what burns in its shape. */
export function wardenMark(m: Matter, kit: VfxKit, mark: Mark, ground: Ground): void {
  if (mark.leaves !== 'fire') return;
  const { x, z } = mark;
  if (mark.shape === 'lane') {
    const yaw = mark.yaw ?? 0;
    const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
    const w = (mark.width ?? 2) / 2;
    // It runs: every tongue a little after the one before, taller toward the middle of its way.
    for (let d = 1; d < mark.radius; d += 1.75) {
      const u = d / mark.radius;
      const px = x + ux * d + uz * rnd(-w, w) * 0.6;
      const pz = z + uz * d - ux * rnd(-w, w) * 0.6;
      tongue(m, px, ground(px, pz), pz, (2.3 + 2.4 * Math.sin(Math.PI * Math.min(1, u + 0.12))) * rnd(0.85, 1.2), rnd(0.9, 1.7), ux * 0.35, uz * 0.35, u * 0.32);
      if (d % 5 < 1.75) m.volumes.spawn({ sheet: 'burst', x: px, y: ground(px, pz) + 0.8, z: pz, vx: ux * 6, vz: uz * 6, vy: 3, drag: 2.2, size: 1.3, grow: rnd(3.2, 4.4), life: rnd(0.6, 0.95), delay: u * 0.3, snap: 1.9, from: 0.16, ramp: 'fire', smoke: 0x2f2521 });
    }
    m.ground.line('heat', x, z, x + ux * mark.radius, z + uz * mark.radius, w * 0.8, 1);
    m.ground.line('char', x, z, x + ux * mark.radius, z + uz * mark.radius, w, 1);
    m.light(x + ux * mark.radius * 0.45, ground(x, z) + 2.4, z + uz * mark.radius * 0.45, 0xff7a30, 26, 22, 1.1, 0.35);
    return;
  }
  if (mark.shape === 'ring') {
    const inner = mark.inner ?? 0;
    const mid = (inner + mark.radius) / 2;
    const n = Math.min(58, Math.round(mid * 3.4));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd(-0.08, 0.08);
      const r = inner + (mark.radius - inner) * (i % 2 ? rnd(0.15, 0.45) : rnd(0.55, 0.9));
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      tongue(m, px, ground(px, pz), pz, rnd(2.6, 4.6), rnd(0.9, 1.5), Math.sin(a) * 0.4, Math.cos(a) * 0.4, rnd(0, 0.12));
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      cinderBurst(m, x + Math.sin(a) * mid, ground(x, z), z + Math.cos(a) * mid);
    }
    m.light(x, ground(x, z) + 3, z, 0xff7a30, 34, mark.radius * 1.8, 0.9, 0.3);
    return;
  }
  m.dustRing(x, ground(x, z), z, mark.radius * 0.8, ASH, 14, 2);
  m.groundFire(x, ground(x, z), z, mark.radius * 0.85, 1.9, 22);
}

function cinderBurst(m: Matter, x: number, y: number, z: number): void {
  m.volumes.spawn({ sheet: 'burst', x, y: y + 1, z, vy: 6, drag: 1.9, size: 1.7, grow: rnd(4, 5.4), life: rnd(0.7, 1.05), delay: rnd(0, 0.08), snap: 1.9, from: 0.16, ramp: 'fire', smoke: 0x2f2521 });
}

/** The point goes into the ground: a pillar of fire where it stands. */
export function wardenErupt(m: Matter, kit: VfxKit, x: number, y: number, z: number, ground: Ground): void {
  cinderErupt(m, kit, x, y, z, true);
  m.fireBurst(x, y, z, 3.4);
  cinderSlam(m, kit, x, y, z, 7, ground, SLAB, BURNT);
  kit.distort(x, y + 2, z, 1);
}

/** Both feet, from high up. */
export function wardenLand(m: Matter, kit: VfxKit, x: number, y: number, z: number, ground: Ground): void {
  m.fireBurst(x, y, z, 2.8);
  cinderSlam(m, kit, x, y, z, 6.2, ground, SLAB, BURNT);
  m.dustRing(x, y, z, 5.5, ASH, 16, 2.2);
  kit.distort(x, y + 1, z, 1);
}

const SKY = 24;
const _bolt = Array.from({ length: SKY * 2 - 1 }, () => new THREE.Vector3());
const _half = Array.from({ length: SKY }, () => new THREE.Vector3());

/** A strike out of the Court's sky, as jagged as the real thing: halved and thrown aside, again and again. */
export function courtBolt(m: Matter, kit: VfxKit, x: number, y: number, z: number, power: number, ground = true): void {
  const last = _bolt.length - 1;
  _bolt[0].set(x + rnd(-14, 14), y + 66, z + rnd(-10, 4));
  _bolt[last].set(x, y, z);
  // 46 steps: thrown aside less the finer it gets.
  const split = (a: number, b: number, off: number): void => {
    if (b - a < 2) return;
    const c = (a + b) >> 1;
    _bolt[c].lerpVectors(_bolt[a], _bolt[b], (c - a) / (b - a));
    _bolt[c].x += rnd(-off, off);
    _bolt[c].y += rnd(-off, off) * 0.35;
    _bolt[c].z += rnd(-off, off) * 0.5;
    split(a, c, off * 0.56);
    split(c, b, off * 0.56);
  };
  split(0, last, 9);
  const look = { core: 0xffffff, mid: 0xffb491, edge: 0xff3a18, intensity: 2.6 };
  for (const from of [0, SKY - 1]) {
    for (let i = 0; i < SKY; i++) _half[i].copy(_bolt[from + i]);
    kit.ribbon('bolt', _half, SKY, { ...look, width: 0.75 + power * 0.5, duration: 0.34 + power * 0.12, delay: from ? 0.02 : 0, reveal: 0.16 });
  }
  for (let k = 0; k < 3; k++) {
    // A fork leaves the way down and dies in the air.
    const at = 8 + Math.floor(Math.random() * 28);
    const way = Math.random() < 0.5 ? -1 : 1;
    const n = 9;
    _half[0].copy(_bolt[at]);
    for (let i = 1; i < n; i++) _half[i].set(_half[i - 1].x + way * rnd(0.2, 3.2), _half[i - 1].y - rnd(0.4, 2.6), _half[i - 1].z + rnd(-1, 1));
    kit.ribbon('bolt', _half, n, { ...look, width: 0.34 + power * 0.2, duration: 0.26, delay: 0.02, reveal: 0.3, taper: true, intensity: 1.8 });
  }
  m.light(x, y + 5, z, 0xff8a60, 50 * power, 40, 0.3, 0.7);
  if (ground) m.fireBurst(x, y, z, 1.6 + power);
}

/** Fire licks along the blade while a blow gathers in it (`u` 0–1), one place a frame. */
export function wardenKindle(m: Matter, x: number, y: number, z: number, u: number): void {
  if (Math.random() > 0.35 + 0.5 * u) return;
  m.fireTrail(x, y, z, 0.4 + u * 0.7);
}

/** The point of the sword over the flagstones as it walks. */
export function wardenDrag(m: Matter, x: number, y: number, z: number): void {
  sparks(m, x, y + 0.15, z, 0.9);
  m.ground.stamp('heat', x, z, 0.5);
}

/** The sword comes out of the floor over `seconds`: grit, cracks that glow, sparks, and at the end the stone lets go. */
export function wardenPull(m: Matter, kit: VfxKit, x: number, y: number, z: number, seconds: number, ground: Ground): void {
  for (let i = 0; i < 9; i++) {
    const u = (i / 8) ** 0.7;
    const a = rnd(0, TAU);
    puff(m, x + Math.sin(a) * 0.5, y + 0.15, z + Math.cos(a) * 0.5, Math.sin(a) * rnd(1, 2.4), rnd(0.5, 1.4) + u, Math.cos(a) * rnd(1, 2.4), 0.45 + 0.4 * u, 1.3, 0.6, ASH, u * seconds);
    m.volumes.spawn({ sheet: 'burst', x: x + rnd(-0.3, 0.3), y: y + 0.2, z: z + rnd(-0.3, 0.3), size: 0.25, grow: 0.8 + 0.8 * u, life: 0.26, delay: u * seconds, snap: 2.4, from: 0.17, to: 0.7, ramp: 'sun', smoke: 0x6a5c50, glow: 0.9 });
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.3, 0.3);
    const l = rnd(1.6, 3.6);
    m.ground.line('heat', x, z, x + Math.sin(a) * l, z + Math.cos(a) * l, 0.2, 1);
    m.flakes.slab({ x: x + Math.sin(a) * 0.8, z: z + Math.cos(a) * 0.8, dx: Math.sin(a), dz: Math.cos(a), lean: rnd(0.7, 1.1), height: rnd(0.4, 0.9), width: rnd(0.5, 0.9), delay: seconds - 0.05 + rnd(0, 0.06), stand: rnd(2.5, 4), color: i % 2 ? SLAB : BURNT });
  }
  m.volumes.spawn({ sheet: 'burst', x, y: ground(x, z) + 0.6, z, vy: 4, drag: 2, size: 0.9, grow: 3, life: 0.8, delay: seconds, snap: 1.9, from: 0.16, ramp: 'fire', smoke: 0x2f2521 });
  kit.distort(x, y + 1, z, 0.3);
}

/** One footfall of something this heavy. */
export function wardenStep(m: Matter, x: number, y: number, z: number, haste: number): void {
  m.dustRing(x, y, z, 0.9 + haste * 0.7, ASH, 6, 0.9 + haste * 0.4);
  chips(m, x, y + 0.1, z, 4 + Math.round(haste * 7), 3.5 + haste * 4, 0, 0, 0.12);
  if (haste > 0.4) {
    m.ground.stamp('heat', x, z, 1, 0.7);
    tongue(m, x, y, z, 1.3, 0.8);
  }
}

/** It roars: the air goes out from it in a wall. */
export function wardenRoar(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  m.dustRing(x, y, z, 7.5, ASH, 20, 2.2);
  m.fireBurst(x, y + 5.5, z, 1.7);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    tongue(m, x + Math.sin(a) * 4.4, y, z + Math.cos(a) * 4.4, rnd(1.6, 3), rnd(0.8, 1.6), Math.sin(a) * 0.8, Math.cos(a) * 0.8, rnd(0, 0.15));
  }
  m.light(x, y + 5, z, 0xff6a2a, 36, 26, 1.2, 0.4);
  kit.distort(x, y + 5, z, 1);
}
