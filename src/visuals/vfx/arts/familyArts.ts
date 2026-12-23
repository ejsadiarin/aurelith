import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { chips, puff, sparks } from './bladeArts';

/**
 * The spear's skills as matter (#83, #101): a stream of real water, ice that
 * grows out of the ground, lightning with the ground it burns. Steel stays steel.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _pts = Array.from({ length: 24 }, () => new THREE.Vector3());
const DUST = 0x9c8560;
const PALE = 0xad9a76;
const BOLT = { core: 0xffffff, mid: 0xa8d8ff, edge: 0x5a7dff };

/** A blow with the last of the reach: a short bright star at the point. */
export function tipGlint(m: Matter, x: number, y: number, z: number, yaw: number): void {
  for (const roll of [0.7, -0.85]) m.edges.blade({ x: x - Math.sin(yaw) * 0.25, y, z: z - Math.cos(yaw) * 0.25, yaw, roll, size: 0.35, grow: 0.8, life: 0.16, sweep: 0.4, color: 0xf2f6fa, edge: 1.1 });
}

/* ---- Undertow --------------------------------------------------------------- */

/** The tell: water is drawn up off the ground round the shaft. */
export function undertowGather(m: Matter, tip: THREE.Vector3, x: number, y: number, z: number): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rnd(-0.3, 0.3);
    m.water.spray(x + Math.cos(a) * 0.9, y + 0.1, z + Math.sin(a) * 0.9, 9, { speed: 2.6, spread: 0.25, size: 0.06, dx: (tip.x - x) * 0.6 - Math.cos(a) * 0.5, dy: 1.2, dz: (tip.z - z) * 0.6 - Math.sin(a) * 0.5, radius: 0.2 });
  }
}

/** The stream, twisted like a rope, from the point out to `length`; it runs that far in `seconds`. */
export function undertowStream(m: Matter, from: THREE.Vector3, yaw: number, length: number, seconds: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (const strand of [0, 1]) {
    const n = 22;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const a = u * 9 + strand * Math.PI;
      const r = 0.24 * Math.min(1, u * 5);
      _pts[i].set(from.x + ux * length * u - uz * Math.cos(a) * r, from.y + Math.sin(a) * r - u * 0.12, from.z + uz * length * u + ux * Math.cos(a) * r);
    }
    m.waterStream(_pts, n, strand ? 0.24 : 0.36, seconds + 0.34, { run: seconds, foam: 1.1, body: 1 });
  }
  m.water.spray(from.x + ux * 0.4, from.y, from.z + uz * 0.4, 46, { speed: 11, spread: 0.32, size: 0.06, dx: ux, dy: 0.12, dz: uz, radius: 0.2 });
}

/** The head of the stream passes: the ground under it is wet, drops fall. */
export function undertowDrip(m: Matter, x: number, y: number, z: number, yaw: number): void {
  m.water.spray(x, y, z, 7, { speed: 2.4, spread: 0.9, size: 0.05, dx: Math.sin(yaw), dy: 0.5, dz: Math.cos(yaw), radius: 0.25 });
}

/** One beat of the pull: the rope of water between the point and the caught one, and the furrow their feet leave. */
export function undertowRope(m: Matter, from: THREE.Vector3, x: number, y: number, z: number, height: number, yaw: number): void {
  const n = 10;
  const side = rnd(-0.18, 0.18);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const sag = Math.sin(Math.PI * u);
    _pts[i].set(from.x + (x - from.x) * u + Math.cos(yaw) * sag * side, from.y + (y + height * 0.5 - from.y) * u - sag * 0.1, from.z + (z - from.z) * u - Math.sin(yaw) * sag * side);
  }
  m.waterStream(_pts, n, 0.27, 0.22, { run: 0.02, foam: 1, body: 1 });
  // Round the waist.
  for (let i = 0; i < 12; i++) {
    const a = (i / 11) * TAU * 1.05;
    _pts[i].set(x + Math.cos(a) * 0.62, y + height * 0.5 + Math.sin(a * 2) * 0.08, z + Math.sin(a) * 0.62);
  }
  m.waterStream(_pts, 12, 0.2, 0.22, { run: 0.02, foam: 1.2, body: 1 });
  puff(m, x, y + 0.12, z, Math.sin(yaw) * 2, 0.5, Math.cos(yaw) * 2, 0.5, 0.7, 0.45, DUST);
  m.water.spray(x, y + height * 0.5, z, 9, { speed: 3, spread: 1, size: 0.05, dx: Math.sin(yaw), dy: 0.5, dz: Math.cos(yaw), radius: 0.4 });
}

/** Onto the point: the water bursts off them. */
export function undertowPoint(m: Matter, x: number, y: number, z: number, height: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.splash(x, y + height * 0.35, z, 1.1, ux * 3, uz * 3);
  m.edges.blade({ x: x - ux * 0.5, y: y + height * 0.55, z: z - uz * 0.5, yaw, roll: 0.5, size: 0.7, grow: 1.7, life: 0.22, sweep: 0.3, color: 0xd6ecf4, edge: 0.8 });
  tipGlint(m, x, y + height * 0.55, z, yaw);
}

/* ---- Icicle ------------------------------------------------------------------- */

/** The tell: breath of cold off the raised point. */
export function icicleChill(m: Matter, tip: THREE.Vector3): void {
  for (let i = 0; i < 4; i++) m.volumes.spawn({ sheet: 'puff', x: tip.x, y: tip.y, z: tip.z, vx: rnd(-0.4, 0.4), vy: rnd(-1, -0.3), vz: rnd(-0.4, 0.4), size: 0.25, grow: 0.8, life: 0.6, fadeIn: 0.15, fadeOut: 0.6, opacity: 0.4, snap: 1.2, from: 0.35, smoke: 0xcfe4f4, heat: 0 });
  m.crystals.shards(tip.x, tip.y, tip.z, 3, 0.8, 0.09);
}

/** The point goes in: ice runs out along the ground, low, then taller, up to where the spike stands. */
export function icicleRun(m: Matter, x: number, y: number, z: number, yaw: number, at: number, reach: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.iceLine(x + ux * 1.6, z + uz * 1.6, x + ux * (at - 0.5), z + uz * (at - 0.5), 0.55, 0.85, 1.5);
  chips(m, x + ux * 1.6, y + 0.1, z + uz * 1.6, 7, 4, ux * 0.5, uz * 0.5, 0.1);
  for (let i = 0; i < 7; i++) {
    const side = i % 2 ? 1 : -1;
    const d = 1.6 + (i / 7) * (reach - 1.6);
    puff(m, x + ux * d, y + 0.15, z + uz * d, -uz * side * 2.6 + ux * 2, 0.4, ux * side * 2.6 + uz * 2, 0.4, 0.8, 0.5, 0xc9dcea, i * 0.012);
  }
}

/** The spike comes up out of the ground with a collar of lesser ones. */
export function icicleRise(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, half: number, height: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd(-0.2, 0.2);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const r = half * rnd(0.8, 1.25);
    m.crystals.spawn({ x: x + dx * r, y: y - 0.06, z: z + dz * r, dx: dx * 0.55 + Math.sin(yaw) * 0.2, dy: 1, dz: dz * 0.55 + Math.cos(yaw) * 0.2, length: height * rnd(0.22, 0.5), width: rnd(0.2, 0.36), delay: rnd(0, 0.05), stand: 9 + rnd(0, 0.8), group: 9001 });
  }
  m.crystals.shards(x, y + 0.5, z, 12, 5, 0.16);
  m.coldMist(x, z, 1.7, 6);
  m.ground.stamp('ice', x, z, 2.2);
  m.light(x, y + 1.2, z, 0xb8e4ff, 8, 7, 0.35);
  kit.distort(x, y + 1, z, 0.25);
}

/* ---- Skybolt ------------------------------------------------------------------- */

const spark = (kit: VfxKit, x: number, y: number, z: number, r: number, duration: number, width = 0.06): void => {
  const a = Math.random() * TAU;
  const b = rnd(-0.7, 0.9);
  _pts[0].set(x, y, z);
  _pts[1].set(x + Math.cos(a) * r, y + b * r, z + Math.sin(a) * r);
  kit.ribbon('bolt', _pts, 2, { width, jitter: r * 0.22, duration, ...BOLT, intensity: 1.8 });
};

/** Small arcs crawling on the shaft, in the hand and where it stands. */
export function skyboltCrackle(kit: VfxKit, x: number, y: number, z: number, r: number): void {
  spark(kit, x, y, z, r, 0.1);
}

/** The throw: the air drags after it, the ground under the front foot gives. */
export function skyboltThrow(m: Matter, x: number, y: number, z: number, from: THREE.Vector3, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.edges.blade({ x: from.x, y: from.y, z: from.z, yaw, roll: 0.4, size: 0.3, grow: 0.75, life: 0.14, sweep: 0.3, color: 0xd5e4ee, edge: 0.35 });
  for (let i = 0; i < 6; i++) puff(m, x + ux * 0.6, y + 0.12, z + uz * 0.6, -ux * rnd(1, 3) + rnd(-1.6, 1.6), rnd(0.3, 1), -uz * rnd(1, 3) + rnd(-1.6, 1.6), 0.45, 0.8, 0.55, DUST);
}

/** One step of the flight: a thread of torn air behind the butt. */
export function skyboltWake(m: Matter, x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
  m.volumes.spawn({ sheet: 'jet', x: x - dx * 0.8, y: y - dy * 0.8, z: z - dz * 0.8, vx: dx * 6, vy: dy * 6, vz: dz * 6, drag: 4, align: 'along', ax: dx, ay: dy, az: dz, size: 1.6, grow: 2.4, aspect: 0.16, life: 0.26, fadeOut: 0.6, heat: 0, smoke: 0xcfe0ea, opacity: 0.32, fps: 60 });
}

/** It goes in: soil thrown up at the foot of it. */
export function skyboltStick(m: Matter, x: number, y: number, z: number, body: boolean): void {
  if (body) sparks(m, x, y, z, 0.8);
  else {
    m.dustRing(x, y, z, 0.7, DUST, 7, 1);
    chips(m, x, y + 0.1, z, 8, 4, 0, 0, 0.1);
  }
}

/** The tell while it stands: grit lifts off the ground in a ring, the size of what is coming. `u` 0–1. */
export function skyboltCall(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number, u: number): void {
  for (let i = 0; i < 4; i++) {
    const a = Math.random() * TAU;
    const r = radius * rnd(0.85, 1);
    m.flakes.spawn({ kind: 'stone', x: x + Math.cos(a) * r, y: y + 0.05, z: z + Math.sin(a) * r, vy: rnd(2, 3.4) * (0.5 + u), size: rnd(0.05, 0.1), life: 0.55, color: 0x8f7f68 });
  }
  if (u > 0.3) {
    const a = Math.random() * TAU;
    _pts[0].set(x, y + 0.3, z);
    _pts[1].set(x + Math.cos(a) * radius * u, y + 0.1, z + Math.sin(a) * radius * u);
    kit.ribbon('bolt', _pts, 2, { width: 0.07, jitter: 0.3, duration: 0.12, ...BOLT, intensity: 1.6 });
  }
}

/** The lightning comes down the shaft; on wet ground it runs out over all of it. */
export function skyboltStrike(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number, wet: boolean): void {
  m.light(x, y + 2, z, 0xcfe6ff, 40, 24, 0.32, 0.7);
  m.ground.stamp('char', x, z, 1.9);
  m.ground.stamp('heat', x, z, 1.1);
  m.dustRing(x, y, z, 1.9, 0xa8916a, 11, 1.7);
  chips(m, x, y + 0.2, z, 16, 8, 0, 0, 0.17);
  const n = wet ? 12 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.25, 0.25);
    const r = radius * rnd(0.7, 1);
    _pts[0].set(x, y + 0.5, z);
    _pts[1].set(x + Math.cos(a) * r * 0.5 + rnd(-0.3, 0.3), y + 0.35, z + Math.sin(a) * r * 0.5 + rnd(-0.3, 0.3));
    _pts[2].set(x + Math.cos(a) * r, y + 0.12, z + Math.sin(a) * r);
    kit.ribbon('bolt', _pts, 3, { width: 0.16, jitter: 0.35, duration: rnd(0.18, 0.34), delay: i * 0.012, ...BOLT, intensity: 2 });
    if (wet) m.water.spray(_pts[2].x, _pts[2].y, _pts[2].z, 14, { speed: 4.5, spread: 0.5, size: 0.06, dy: 1, radius: 0.3 });
  }
  kit.distort(x, y + 1, z, 0.5);
}

/** Back in the hand. */
export function skyboltCaught(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  for (let i = 0; i < 3; i++) spark(kit, x, y, z, 0.6, 0.16);
  m.edges.blade({ x, y, z, yaw: yaw + 0.8, roll: 1.2, size: 0.25, grow: 0.6, life: 0.16, sweep: 0.4, color: 0xe4eef6, edge: 0.8 });
}

/* ---- Heron Vault ------------------------------------------------------------------ */

/** The butt goes into the ground ahead and the weight comes onto it. */
export function heronPlant(m: Matter, x: number, y: number, z: number): void {
  chips(m, x, y + 0.08, z, 6, 3, 0, 0, 0.09);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rnd(-0.3, 0.3);
    puff(m, x, y + 0.1, z, Math.cos(a) * 2, 0.5, Math.sin(a) * 2, 0.35, 0.7, 0.5, DUST);
  }
}

export function heronLeap(m: Matter, x: number, y: number, z: number, yaw: number): void {
  for (let i = 0; i < 8; i++) {
    const a = yaw + Math.PI + rnd(-0.8, 0.8);
    puff(m, x, y + 0.15, z, Math.sin(a) * rnd(2, 4.4), rnd(0.4, 1.4), Math.cos(a) * rnd(2, 4.4), 0.45, 0.8, 0.55, DUST);
  }
}

/** Down, and the point driven back the way they came from. */
export function heronLand(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, reach: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  _pts[0].set(x + ux * 1, y + 1.05, z + uz * 1);
  _pts[1].set(x + ux * reach, y + 0.95, z + uz * reach);
  kit.ribbon('trail', _pts, 2, { width: 0.08, duration: 0.3, reveal: 0.08, erode: 0.45, taper: true, core: 0xf4f8fb, mid: 0xb4c6d4, edge: 0x5b7488, intensity: 1.9 });
  m.edges.blade({ x: x + ux * (reach - 2.4), y: y + 1, z: z + uz * (reach - 2.4), yaw, roll: 0.3, size: 0.7, grow: 1.5, life: 0.22, color: 0xcfdfe8, edge: 0.5 });
  m.dustRing(x, y, z, 1.1, DUST, 10, 1.1);
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1;
    const u = 1 + i * 0.5;
    puff(m, x + ux * u, y + 0.15, z + uz * u, -uz * side * 3 + ux * 3, rnd(0.3, 1), ux * side * 3 + uz * 3, 0.38, 0.75, 0.5, PALE, i * 0.006);
  }
}
