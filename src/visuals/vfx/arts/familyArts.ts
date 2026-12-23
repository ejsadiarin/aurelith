import * as THREE from 'three';
import { FAMILIES } from '../../../combat/families';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { chips, puff, sparks } from './bladeArts';

/**
 * The other blades' skills and the elemental ones as matter (#83, #101): real
 * water, ice that grows out of the ground, fire on steel, moved air, lightning
 * with the ground it burns. Steel stays steel.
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

/* ---- Windshear ---------------------------------------------------------------------- */

const GALE = 0xc4ecd6;

/** The tell: air drawn in under the crossed arms, dust with it. */
export function windshearGather(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rnd(-0.2, 0.2);
    const r = rnd(1.4, 2.2);
    // Round and in.
    puff(m, x + Math.cos(a) * r, y + 0.15, z + Math.sin(a) * r, -Math.cos(a) * 4 - Math.sin(a) * 3.4, 0.4, -Math.sin(a) * 4 + Math.cos(a) * 3.4, 0.4, 0.5, 0.5, i % 2 ? DUST : PALE);
  }
}

/** One step of the flight: the two crossed edges, whatever they carry, and the ground parted under them. */
export function windshearFly(m: Matter, x: number, y: number, z: number, yaw: number, roll: number, top: number, fire: boolean, beat: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = top / 1.75;
  for (const side of [-1, 1]) {
    if (beat % 2 === 0) m.edges.blade({ x: x - ux * s * 0.9, y: y + 1.2, z: z - uz * s * 0.9, yaw, roll: roll * side, size: s, grow: s * 1.04, life: 0.085, speed: FAMILIES.windshear.speed, color: fire ? 0xffb066 : GALE, edge: fire ? 0.9 : 1.1 });
    if (!fire) continue;
    const u = rnd(-1, 1);
    m.fireTrail(x - uz * u * 1.3 * side, y + 1.2 + Math.abs(u) * Math.sin(roll) * 1.1 * Math.sign(u * side), z + ux * u * 1.3 * side, 0.55);
  }
  if (beat % 2) return;
  for (const side of [-1, 1]) {
    puff(m, x - uz * side * 0.5, y + 0.2, z + ux * side * 0.5, -uz * side * rnd(3, 6) + ux * 6, rnd(0.6, 2), ux * side * rnd(3, 6) + uz * 6, 0.55, 0.9, 0.6, DUST);
    m.flakes.spawn({ kind: 'reed', x, y: y + rnd(0.3, 1.8), z, vx: ux * rnd(8, 15) - uz * side * rnd(1, 5), vy: rnd(0.5, 3), vz: uz * rnd(8, 15) + ux * side * rnd(1, 5), size: rnd(0.3, 0.6), life: rnd(0.8, 1.6), color: 0xa8b05a });
  }
}

/** One of its two edges goes through someone. */
export function windshearCut(m: Matter, x: number, y: number, z: number, yaw: number, roll: number): void {
  m.edges.blade({ x: x - Math.sin(yaw) * 1.2, y, z: z - Math.cos(yaw) * 1.2, yaw, roll, size: 1.3, grow: 1.9, life: 0.24, sweep: 0.28, color: 0xdcefe4, edge: 0.8 });
  for (let i = 0; i < 3; i++) puff(m, x, y, z, Math.sin(yaw) * rnd(2, 5) + rnd(-2, 2), rnd(0, 2), Math.cos(yaw) * rnd(2, 5) + rnd(-2, 2), 0.35, 0.6, 0.45, 0xc9d8cc);
}

/** Where they end: the air lets go. */
export function windshearEnd(m: Matter, x: number, y: number, z: number, yaw: number): void {
  m.dustRing(x, y, z, 1, DUST, 8, 1.1);
  for (let i = 0; i < 6; i++) {
    const a = yaw + rnd(-1, 1);
    puff(m, x, y + 0.8, z, Math.sin(a) * 4, rnd(0.5, 2.4), Math.cos(a) * 4, 0.6, 1, 0.5, 0xcfdcd2);
  }
}

/* ---- Emberbrand ----------------------------------------------------------------------- */

/** Fire struck down the steel. */
export function emberLight(m: Matter, grip: THREE.Vector3, tip: THREE.Vector3, x: number, y: number, z: number): void {
  for (let i = 0; i < 6; i++) {
    const u = 0.15 + i * 0.17;
    m.fireTrail(grip.x + (tip.x - grip.x) * u, grip.y + (tip.y - grip.y) * u, grip.z + (tip.z - grip.z) * u, 0.5);
  }
  sparks(m, grip.x, grip.y, grip.z, 1);
  m.light(tip.x, tip.y, tip.z, 0xff9a4a, 12, 11, 0.8, 0.3);
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * TAU;
    puff(m, x, y + 0.15, z, Math.cos(a) * 3, 0.5, Math.sin(a) * 3, 0.45, 0.8, 0.5, 0x8d7558);
  }
}

/** While it burns: low flame clinging to the outer blade, dragged behind it, and now and then an ember. */
export function emberBurn(m: Matter, grip: THREE.Vector3, tip: THREE.Vector3, vx: number, vy: number, vz: number): void {
  const u = rnd(0.25, 1);
  const x = grip.x + (tip.x - grip.x) * u;
  const y = grip.y + (tip.y - grip.y) * u;
  const z = grip.z + (tip.z - grip.z) * u;
  m.volumes.spawn({ sheet: 'burst', x, y, z, vx: vx * 0.12, vy: vy * 0.12 + 0.9, vz: vz * 0.12, drag: 1.5, size: 0.26, grow: rnd(0.42, 0.62), life: rnd(0.16, 0.28), from: 0.17, to: 0.46, snap: 1.1, fadeOut: 0.5, ramp: 'fire', smoke: 0x5a3422, opacity: 1, glow: 1.5 });
  if (Math.random() < 0.14) m.flakes.spawn({ kind: 'petal', x, y, z, vx: rnd(-0.5, 0.5), vy: rnd(0.4, 1.4), vz: rnd(-0.5, 0.5), size: rnd(0.03, 0.06), life: rnd(0.5, 1), color: 0xffa040 });
}

/** It lights the one who carries it. */
export function emberGlow(m: Matter, tip: THREE.Vector3): void {
  m.light(tip.x, tip.y, tip.z, 0xff8a3a, 3.4, 6, 0.6, 0.4);
}

/** Water: gone, in a cloud. */
export function emberOut(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd(-0.2, 0.2);
    puff(m, x + Math.cos(a) * 0.4, y + rnd(0.4, 1.4), z + Math.sin(a) * 0.4, Math.cos(a) * 2.6, rnd(1, 2.6), Math.sin(a) * 2.6, 0.7, 1.4, 0.8, 0xdfe8ec);
  }
}

/* ---- Thunderstep ------------------------------------------------------------------------ */

/** The tell: arcs from the steel to the ground on both sides. */
export function thunderCoil(m: Matter, kit: VfxKit, x: number, y: number, z: number, u: number): void {
  const a = Math.random() * TAU;
  _pts[0].set(x + rnd(-0.2, 0.2), y + 0.8, z + rnd(-0.2, 0.2));
  _pts[1].set(x + Math.cos(a) * (0.7 + u * 0.7), y + 0.05, z + Math.sin(a) * (0.7 + u * 0.7));
  kit.ribbon('bolt', _pts, 2, { width: 0.09, jitter: 0.25, duration: 0.1, ...BOLT, intensity: 1.9 });
  chips(m, _pts[1].x, _pts[1].y, _pts[1].z, 1, 2.6, 0, 0, 0.07);
}

/** The step: one jagged way through the air, burnt into the ground; over water it lifts. */
export function thunderWay(m: Matter, kit: VfxKit, from: THREE.Vector3, to: THREE.Vector3, wet: boolean): void {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const n = Math.max(3, Math.min(12, Math.round(len / 1.1)));
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const off = i === 0 || i === n - 1 ? 0 : rnd(-0.45, 0.45) * (k ? 1.5 : 1);
      _pts[i].set(from.x + dx * u - uz * off, from.y + (to.y - from.y) * u + 0.95 + (k ? rnd(-0.5, 0.6) : rnd(-0.15, 0.15)), from.z + dz * u + ux * off);
    }
    kit.ribbon('bolt', _pts, n, { width: k ? 0.1 : 0.26, jitter: k ? 0.3 : 0.12, duration: k ? 0.2 + k * 0.05 : 0.3, ...BOLT, intensity: k ? 1.6 : 2.3 });
  }
  m.ground.line('char', from.x, from.z, to.x, to.z, 0.7, 0.8);
  m.ground.line('heat', from.x, from.z, to.x, to.z, 0.34, 0.8);
  for (let i = 0; i < Math.round(len * 1.6); i++) {
    const u = (i + 0.5) / Math.round(len * 1.6);
    const side = i % 2 ? 1 : -1;
    const x = from.x + dx * u;
    const y = from.y + (to.y - from.y) * u;
    const z = from.z + dz * u;
    if (wet) m.water.spray(x, y + 0.1, z, 9, { speed: 5, spread: 0.5, size: 0.06, dx: -uz * side * 0.7, dy: 1, dz: ux * side * 0.7, radius: 0.25 });
    else puff(m, x, y + 0.15, z, -uz * side * rnd(2.4, 5), rnd(0.4, 1.4), ux * side * rnd(2.4, 5), 0.45, 0.8, 0.65, DUST);
  }
  m.light((from.x + to.x) / 2, from.y + 1.4, (from.z + to.z) / 2, 0xbfe0ff, 24, 16, 0.22, 0.7);
}

/** Someone it went through. */
export function thunderThrough(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number): void {
  for (let i = 0; i < 2; i++) spark(kit, x, y, z, 1, 0.2, 0.1);
  m.edges.blade({ x: x - Math.sin(yaw) * 1.1, y, z: z - Math.cos(yaw) * 1.1, yaw, roll: rnd(-0.5, 0.5), size: 1.2, grow: 1.7, life: 0.2, sweep: 0.25, color: 0xd6e8f8, edge: 0.9 });
}

/** Raised stone took it: it runs down the face into the ground. */
export function thunderGrounded(m: Matter, kit: VfxKit, x: number, y: number, z: number): void {
  for (let i = 0; i < 6; i++) {
    _pts[0].set(x + rnd(-0.8, 0.8), y + rnd(1, 2.2), z + rnd(-0.3, 0.3));
    _pts[1].set(x + rnd(-1.4, 1.4), y + 0.05, z + rnd(-0.8, 0.8));
    kit.ribbon('bolt', _pts, 2, { width: 0.12, jitter: 0.4, duration: rnd(0.16, 0.3), delay: i * 0.02, ...BOLT, intensity: 1.8 });
  }
  chips(m, x, y + 1, z, 12, 5, 0, 0, 0.13);
  m.dustRing(x, y, z, 0.9, DUST, 8, 1.1);
}

/* ---- Crescendo ----------------------------------------------------------------------------- */

/** One running cut: brighter and wider the further into it. `u` 0–1. */
export function crescendoCut(m: Matter, x: number, y: number, z: number, yaw: number, right: boolean, range: number, u: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.edges.blade({ x, y: y + 1.05, z, yaw: yaw + (right ? 0.12 : -0.12), roll: right ? 0.66 : -0.66, size: range * 0.42, grow: range * (0.66 + u * 0.2), life: 0.2, sweep: 0.34, color: 0xd6e0ea, edge: 0.35 + u * 0.5 });
  const side = right ? 1 : -1;
  for (let i = 0; i < 3; i++) puff(m, x + ux * rnd(0.8, 2), y + 0.15, z + uz * rnd(0.8, 2), uz * side * rnd(2, 4) + ux * 2, rnd(0.2, 1), -ux * side * rnd(2, 4) + uz * 2, 0.36, 0.65, 0.5, PALE);
}

/** The crossed one that ends it; `u` 0–1 is the tempo spent. */
export function crescendoEnd(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, range: number, u: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = 0.85 + u * 0.4;
  for (const side of [-1, 1]) m.edges.blade({ x, y: y + 1.1, z, yaw, roll: side * 0.78, size: range * 0.55 * s, grow: range * s, life: 0.36, sweep: 0.24, color: 0xdfe8f0, edge: 0.7 + u * 0.7 });
  m.dustRing(x + ux * 2, y, z + uz * 2, 1 + u * 0.7, DUST, 10, 1.2);
  chips(m, x + ux * 2, y + 0.2, z + uz * 2, Math.round(6 + u * 14), 5 + u * 3, ux * 0.4, uz * 0.4, 0.13);
  for (let i = 0; i < 10; i++) {
    const a = yaw + rnd(-0.8, 0.8);
    const v = rnd(4, 9) * s;
    puff(m, x + ux * 1.6, y + 0.2, z + uz * 1.6, Math.sin(a) * v, rnd(0.4, 1.8), Math.cos(a) * v, rnd(0.5, 0.7), 1, 0.58, DUST);
  }
  if (u > 0.4) kit.distort(x + ux * 2, y + 1, z + uz * 2, 0.2 + u * 0.3);
}

/** Tempo on the steel: a thin ring of air off each point as it grows. */
export function tempoRise(m: Matter, tip: THREE.Vector3, yaw: number, u: number): void {
  m.edges.blade({ x: tip.x, y: tip.y, z: tip.z, yaw, roll: rnd(-1, 1), size: 0.14, grow: 0.26 + u * 0.34, life: 0.2, sweep: 0.4, color: 0xf4f0dc, edge: 0.4 + u * 0.7 });
}

/* ---- Sunfall ---------------------------------------------------------------------------------- */

const EMBERS = [0xffb040, 0xff7a24, 0xffd98a] as const;

/** Where it comes down: embers running round the rim and drawn in, the ground beginning to glow. */
export function sunfallMark(m: Matter, x: number, z: number, radius: number, life: number): void {
  const n = 54;
  for (let i = 0; i < n; i++) {
    const inner = i % 3 === 0;
    m.flakes.spawn({ kind: 'petal', x, y: 0, z, size: rnd(0.12, 0.24), life: life + rnd(0, 0.15), delay: (i / n) * 0.12, color: EMBERS[i % 3], orbit: { x, z, r: (inner ? radius * 0.5 : radius * 0.94) + rnd(-0.1, 0.1), speed: inner ? -3 : 2.6, angle: (i / n) * TAU } });
  }
  m.ground.stamp('heat', x, z, radius * 0.5, 0.5);
}

export function sunfallLeap(m: Matter, x: number, y: number, z: number): void {
  m.dustRing(x, y, z, 1.2, DUST, 11, 1.2);
  chips(m, x, y + 0.1, z, 10, 5, 0, 0, 0.12);
}

/** The axe head catches: fire dragged over with it, more the nearer the ground. `u` 0–1. */
export function sunfallTrail(m: Matter, tip: THREE.Vector3, u: number): void {
  m.fireTrail(tip.x, tip.y, tip.z, 0.4 + u * 0.6);
  if (u > 0.5) m.fireTrail(tip.x, tip.y + 0.3, tip.z, 0.5 + u * 0.4);
}

/** Down in fire: the ground opens under the head, slabs round it, a burst that rolls up. */
export function sunfallLand(m: Matter, kit: VfxKit, x: number, y: number, z: number, radius: number, wet: boolean): void {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + rnd(-0.15, 0.15);
    const sx = Math.cos(a);
    const sz = Math.sin(a);
    const r = radius * rnd(0.34, 0.5);
    m.flakes.slab({ x: x + sx * r, z: z + sz * r, dx: sx, dz: sz, lean: rnd(0.6, 1), height: rnd(0.7, 1.3), width: rnd(0.4, 0.75), stand: rnd(1.6, 2.6), color: i % 3 ? 0xa89070 : 0x86694a });
  }
  chips(m, x, y + 0.3, z, 20, 8.5, 0, 0, 0.2);
  kit.distort(x, y + 0.8, z, 0.6);
  if (wet) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      puff(m, x + Math.cos(a) * 0.8, y + 0.5, z + Math.sin(a) * 0.8, Math.cos(a) * rnd(3, 6), rnd(1.5, 5), Math.sin(a) * rnd(3, 6), 1.1, 1.6, 0.85, 0xdfe8ec);
    }
    m.fireBurst(x, y, z, radius * 0.36);
    return;
  }
  m.fireBurst(x, y, z, radius * 0.62);
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * TAU;
    const v = rnd(3, 9);
    m.flakes.spawn({ kind: 'petal', x, y: y + 0.5, z, vx: Math.cos(a) * v, vy: rnd(3, 9), vz: Math.sin(a) * v, size: rnd(0.06, 0.13), life: rnd(1, 2), color: EMBERS[i % 3] });
  }
}

/* ---- Eclipse Edge ------------------------------------------------------------------------------- */

const DARK = 0x1d0f2e;

/** The tell: light and dust run in towards the hidden blade. */
export function eclipseDraw(m: Matter, tip: THREE.Vector3, x: number, y: number, z: number): void {
  for (let i = 0; i < 5; i++) {
    const a = Math.random() * TAU;
    const r = rnd(1.4, 2.4);
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    puff(m, px, y + rnd(0.3, 1.6), pz, (tip.x - px) * 3, (tip.y - y - 1) * 1.5, (tip.z - pz) * 3, 0.36, 0.4, 0.5, 0x4a3a5c);
  }
  m.volumes.spawn({ sheet: 'burst', x: tip.x, y: tip.y, z: tip.z, size: 0.5, grow: 0.2, life: 0.22, from: 0.2, to: 0.5, ramp: 'void', smoke: 0x120a1e, glow: 0.7 });
}

/** The mouth of it, where the blade is: a small orb of nothing. Call every frame of the window. */
export function eclipseMouth(m: Matter, tip: THREE.Vector3, r: number): void {
  m.edges.orb('void', tip.x, tip.y, tip.z, r);
}

/** A shot goes in: pulled long, and gone. */
export function eclipseSwallow(m: Matter, x: number, y: number, z: number, tip: THREE.Vector3): void {
  const dx = tip.x - x;
  const dy = tip.y - y;
  const dz = tip.z - z;
  for (let i = 0; i < 5; i++) {
    const u = i / 5;
    m.volumes.spawn({ sheet: 'burst', x: x + dx * u, y: y + dy * u, z: z + dz * u, vx: dx * 4, vy: dy * 4, vz: dz * 4, drag: 5, size: 0.5 - u * 0.2, grow: 0.12, life: 0.24, delay: u * 0.05, from: 0.2, to: 0.6, ramp: 'void', smoke: 0x120a1e, glow: 1 });
  }
}

/** The cut: a sheet of dark as wide as the blade's sweep, its rim the only light. */
export function eclipseCut(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, range: number, shots: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = 1 + shots * 0.06;
  m.edges.blade({ x, y: y + 1.05, z, yaw, roll: 0.06, size: range * 0.6, grow: range * s, life: 0.36, sweep: 0.3, color: DARK, edge: 0.12 });
  m.edges.blade({ x, y: y + 1.0, z, yaw, roll: 0.03, size: range * 0.5, grow: range * 0.92 * s, life: 0.3, sweep: 0.3, delay: 0.015, color: 0x5a2f8e, edge: 0.2 + shots * 0.12 });
  // Its body: nothing to see through, laid along the arc in the order the blade passes.
  for (let i = 0; i < 26; i++) {
    const u = i / 25;
    const a = yaw + (0.5 - u) * -2;
    const d = range * (0.84 - Math.abs(u - 0.5) * 0.24);
    puff(m, x + Math.sin(a) * d, y + 1.02 + rnd(-0.06, 0.06), z + Math.cos(a) * d, Math.sin(a) * 2.4, 0, Math.cos(a) * 2.4, 0.34, 0.42, 1.3, 0x07030d, u * 0.05);
  }
  for (let i = 0; i < 12; i++) {
    const a = yaw + rnd(-1, 1);
    const d = range * rnd(0.6, 0.95);
    m.volumes.spawn({ sheet: 'burst', x: x + Math.sin(a) * d, y: y + rnd(0.7, 1.3), z: z + Math.cos(a) * d, vx: ux * 5, vz: uz * 5, vy: rnd(-0.3, 0.8), drag: 2.4, size: 0.5, grow: rnd(0.9, 1.5), life: rnd(0.35, 0.6), from: 0.18, ramp: 'void', smoke: 0x120a1e, glow: 0.8 });
    puff(m, x + Math.sin(a) * d * 0.7, y + 0.15, z + Math.cos(a) * d * 0.7, Math.sin(a) * 5, 0.5, Math.cos(a) * 5, 0.5, 0.9, 0.5, 0x7a6a72);
  }
  if (shots > 0) kit.distort(x + ux * 2, y + 1, z + uz * 2, 0.2 + shots * 0.08);
}

/** One step of the dark going on past the blade; what lay on the ground is lifted into it. */
export function eclipseFly(m: Matter, x: number, y: number, z: number, yaw: number, half: number, speed: number, u: number, beat: number): void {
  const s = half * (1.1 - u * 0.3);
  if (beat % 2 === 0) {
    m.edges.blade({ x: x - Math.sin(yaw) * s * 0.9, y: y + 1.05, z: z - Math.cos(yaw) * s * 0.9, yaw, roll: 0.05, size: s, grow: s * 1.03, life: 0.085, speed, color: DARK, edge: 0.14 });
  }
  for (let i = -2; i <= 2; i++) puff(m, x + Math.cos(yaw) * i * half * 0.42 - Math.sin(yaw) * i * i * 0.13, y + 1.02, z - Math.sin(yaw) * i * half * 0.42 - Math.cos(yaw) * i * i * 0.13, Math.sin(yaw) * speed * 0.5, 0, Math.cos(yaw) * speed * 0.5, 0.36 * (1.2 - u * 0.5), 0.2, 1.3, 0x07030d);
  const side = rnd(-0.9, 0.9) * half;
  m.volumes.spawn({ sheet: 'burst', x: x + Math.cos(yaw) * side, y: y + rnd(0.7, 1.3), z: z - Math.sin(yaw) * side, vy: rnd(-0.2, 0.6), size: 0.5, grow: rnd(0.8, 1.3), life: rnd(0.35, 0.6), from: 0.2, ramp: 'void', smoke: 0x120a1e, glow: 0.7 });
  if (beat % 2) m.flakes.spawn({ kind: 'stone', x: x + Math.cos(yaw) * side, y: y + 0.1, z: z - Math.sin(yaw) * side, vx: Math.sin(yaw) * 5, vy: rnd(2, 5), vz: Math.cos(yaw) * 5, size: rnd(0.05, 0.12), life: 0.8, color: 0x6a5c62 });
}

/* ---- High Noon ------------------------------------------------------------------------------------ */

/** The butt goes in under the sun: dust rolls out, daylight comes down the haft. */
export function noonStrike(m: Matter, kit: VfxKit, tip: THREE.Vector3, x: number, y: number, z: number): void {
  m.dustRing(x, y, z, 1.3, 0xc0a06a, 11, 1.3);
  chips(m, x, y + 0.1, z, 12, 5, 0, 0, 0.12);
  m.light(tip.x, tip.y + 0.4, tip.z, 0xffd27a, 14, 16, 1.2);
  for (const roll of [0.4, 2]) m.edges.blade({ x: tip.x, y: tip.y - 0.2, z: tip.z, yaw: roll, roll: Math.PI / 2, size: 0.3, grow: 1.1, life: 0.34, sweep: 0.4, color: 0xffdf9e, edge: 1 });
  kit.distort(x, y + 0.4, z, 0.35);
}

/** While it rises: motes of daylight drawn up round the hero, thicker and brighter towards noon. */
export function noonRise(m: Matter, tip: THREE.Vector3, x: number, y: number, z: number, power: number): void {
  const a = Math.random() * TAU;
  const r = rnd(0.5, 1.3);
  m.flakes.spawn({ kind: 'petal', x: x + Math.cos(a) * r, y: y + rnd(0, 0.4), z: z + Math.sin(a) * r, vx: -Math.sin(a) * 1.2, vy: rnd(1, 2.4) * (0.6 + power), vz: Math.cos(a) * 1.2, size: rnd(0.04, 0.08) * (0.8 + power * 0.7), life: rnd(0.7, 1.2), color: power > 0.6 ? 0xffb040 : 0xffd98a });
  // Heat off the head of the axe.
  m.volumes.spawn({ sheet: 'puff', x: tip.x, y: tip.y, z: tip.z, vy: rnd(0.8, 1.6), size: 0.2, grow: 0.5 + power * 0.4, life: 0.6, fadeIn: 0.2, fadeOut: 0.7, opacity: 0.16 + power * 0.16, snap: 1.2, from: 0.3, smoke: 0xf0d6a0, heat: 0 });
}

/** The axe lights the ground round it as it nears its height. */
export function noonGlow(m: Matter, tip: THREE.Vector3, power: number): void {
  m.light(tip.x, tip.y, tip.z, 0xffb65a, 1.5 + power * 6, 6 + power * 4, 0.5, 0.2);
}

/** Burnt out: smoke off the shoulders and the steel. */
export function noonOut(m: Matter, tip: THREE.Vector3, x: number, y: number, z: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    puff(m, x + Math.cos(a) * 0.3, y + rnd(0.7, 1.6), z + Math.sin(a) * 0.3, Math.cos(a) * 0.8, rnd(1, 2.2), Math.sin(a) * 0.8, 0.4, 1.4, 0.6, 0x5c524c);
  }
  puff(m, tip.x, tip.y, tip.z, 0, 1.2, 0, 0.4, 1.4, 0.7, 0x4c4440);
}

/* ---- Winter's Edge ----------------------------------------------------------------------------------- */

/** The tell: breath in the air, rime creeping out round the feet towards the scabbard. */
export function winterBreath(m: Matter, hilt: THREE.Vector3, x: number, y: number, z: number, u: number): void {
  m.volumes.spawn({ sheet: 'puff', x: hilt.x, y: hilt.y, z: hilt.z, vx: rnd(-0.5, 0.5), vy: rnd(-0.6, 0.2), vz: rnd(-0.5, 0.5), size: 0.2, grow: 0.7, life: 0.55, fadeIn: 0.15, fadeOut: 0.6, opacity: 0.45, snap: 1.2, from: 0.35, smoke: 0xd4e8f6, heat: 0 });
  const a = Math.random() * TAU;
  m.crystals.spawn({ x: x + Math.cos(a) * (0.5 + u), y: y - 0.04, z: z + Math.sin(a) * (0.5 + u), dx: Math.cos(a) * 0.5, dy: 1, dz: Math.sin(a) * 0.5, length: rnd(0.12, 0.3), width: 0.1, stand: 0.5 });
}

/** The draw: a pale level edge, and the cold it leaves standing in the very shape of the cut. */
export function winterCut(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, range: number, half: number, heightAt: (x: number, z: number) => number): void {
  m.edges.blade({ x, y: y + 1.05, z, yaw, roll: -0.1, size: range * 0.55, grow: range, life: 0.36, sweep: 0.24, color: 0xc4e6fa, edge: 0.8 });
  const n = 30;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const a = yaw + (0.5 - u) * -2 * half;
    // Tallest in the middle of the sweep; two rows, the outer one leaning on with the blow.
    const d = range * (i % 2 ? 0.86 : 0.66) + rnd(-0.2, 0.2);
    const px = x + Math.sin(a) * d;
    const pz = z + Math.cos(a) * d;
    const tall = (0.4 + Math.sin(Math.PI * u) * 0.9) * rnd(0.6, 1.15);
    m.crystals.spawn({ x: px, y: heightAt(px, pz) - 0.05, z: pz, dx: Math.sin(a) * 0.8, dy: 1, dz: Math.cos(a) * 0.8, length: tall, width: 0.18 + tall * 0.24, delay: u * 0.07, stand: rnd(1.1, 1.7) });
  }
  for (let i = 0; i < 9; i++) {
    const a = yaw + rnd(-half, half);
    const d = rnd(1, range * 0.8);
    puff(m, x + Math.sin(a) * d, y + rnd(0.2, 1.2), z + Math.cos(a) * d, Math.sin(a) * 4, 0.2, Math.cos(a) * 4, 0.6, 1.1, 0.5, 0xc9dfee);
  }
  m.crystals.shards(x + Math.sin(yaw) * 2.6, y + 1, z + Math.cos(yaw) * 2.6, 12, 6, 0.1, Math.sin(yaw) * 0.6, Math.cos(yaw) * 0.6);
  m.light(x + Math.sin(yaw) * 2.6, y + 1.4, z + Math.cos(yaw) * 2.6, 0xb8e4ff, 9, 9, 0.35);
  kit.distort(x + Math.sin(yaw) * 2.6, y + 1, z + Math.cos(yaw) * 2.6, 0.18);
}
