import * as THREE from 'three';
import type { EdgeElement } from '../../../combat/elements/table';
import type { SpellVfx as Vfx } from '../../Vfx';
import { HEX_WHITE } from '../HexLight';

/**
 * How the defences of #104 are raised, struck and lost, beside their standing
 * light (`HexLight`, `SignLight`, `WardLight`). Light by the owner's word
 * (docs/ART_BIBLE.md → Magic guards); water, ice and dust where they touch the world.
 */
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const _n = new THREE.Vector3();
export const STORM_LIGHT = 0xffe04a;
export const ICE_LIGHT = 0x6cc8ff;
const CARRY: Readonly<Record<EdgeElement, number>> = { solar: 0xff5a10, tide: 0x1f9cff, frost: 0xa8e4ff };

/** Light gathers where a barrier will stand. */
export function barrierRaise(v: Vfx, x: number, y: number, z: number): void {
  v.matter.light(x, y + 1.3, z, 0xcfe4ff, 9, 9, 0.8);
  v.hex.burst(x, y + 0.4, z, 14, { tint: HEX_WHITE, speed: 2.4, dy: 0.8, size: 0.03, rise: 0.8, life: 0.8, outlines: 0.2 });
}

/** A blow on a barrier, facing (nx, nz) there; `broke`: cells it took with it. */
export function barrierStruck(v: Vfx, x: number, y: number, z: number, nx: number, nz: number, broke: number): void {
  _n.set(nx, 0, nz);
  if (_n.lengthSq() < 0.01) _n.set(0, 1, 0);
  _n.normalize();
  const big = Math.min(1, broke / 5);
  v.kit.spawn('ring', { x: x + _n.x * 0.12, y, z: z + _n.z * 0.12, normal: _n, from: 0.15, to: 0.9 + big * 1.3, duration: 0.3 + big * 0.14, erode: 0.35, core: 0xffffff, mid: 0xbcd8ff, edge: 0x5a90ff, intensity: 1.5 + big });
  v.hex.burst(x, y, z, 10 + broke * 5, { tint: HEX_WHITE, speed: 3.4 + big * 3, dx: _n.x * 0.7, dz: _n.z * 0.7, outlines: 0.35, size: 0.03 + big * 0.012, life: 0.6 });
  v.matter.light(x, y, z, 0xdcebff, 7 + big * 10, 7, 0.32);
  if (big > 0.5) v.kit.distort(x, y, z, 0.2 + big * 0.15);
}

/** Storm left in a barrier or a veil jumps to whoever touches it. */
export function shock(v: Vfx, from: THREE.Vector3, to: THREE.Vector3): void {
  v.chainLightning([from, to]);
  v.hex.burst(to.x, to.y, to.z, 12, { tint: STORM_LIGHT, speed: 4.5, size: 0.028, life: 0.4 });
  v.matter.light(to.x, to.y, to.z, STORM_LIGHT, 9, 6, 0.2, 0.6);
}

/** The curtain comes up out of a line of spray. `along` is the wall's own direction. */
export function veilRaise(v: Vfx, x: number, y: number, z: number, yaw: number, width: number): void {
  for (let i = 0; i < 7; i++) {
    const u = (i / 6 - 0.5) * width * 0.92;
    v.matter.water.spray(x + Math.cos(yaw) * u, y + 0.1, z - Math.sin(yaw) * u, 26, { speed: 3.6, spread: 0.4, size: 0.06, dy: 1 });
  }
  v.matter.light(x, y + 1.2, z, 0x4fc6ff, 8, 8, 0.8);
}

/** Drops run down it and jump off its foot: called a few times a second while it stands. */
export function veilDrip(v: Vfx, x: number, y: number, z: number, yaw: number, width: number): void {
  const u = rnd(-0.48, 0.48) * width;
  v.matter.water.spray(x + Math.cos(yaw) * u, y + 0.1, z - Math.sin(yaw) * u, 5, { speed: 1.5, spread: 0.7, size: 0.045, dy: 0.7 });
}

export function veilThrough(v: Vfx, x: number, y: number, z: number, dx: number, dz: number): void {
  v.matter.water.spray(x, y, z, 34, { speed: 3.4, spread: 0.6, size: 0.05, dx: dx * 0.8, dy: 0.3, dz: dz * 0.8 });
  v.matter.light(x, y, z, 0x7fd8ff, 6, 5, 0.25);
}

/** The veil lets go, or boils away. */
export function veilFall(v: Vfx, x: number, y: number, z: number, yaw: number, width: number): void {
  for (let i = 0; i < 5; i++) {
    const u = (i / 4 - 0.5) * width * 0.85;
    v.matter.water.spray(x + Math.cos(yaw) * u, y + 0.9, z - Math.sin(yaw) * u, 24, { speed: 1.8, spread: 0.7, size: 0.06, dy: -0.2 });
  }
}

/** Frost runs up the veil and it stands still. */
export function veilFreeze(v: Vfx, x: number, y: number, z: number, yaw: number, width: number): void {
  for (let i = 0; i < 6; i++) {
    const u = (i / 5 - 0.5) * width * 0.9;
    const px = x + Math.cos(yaw) * u;
    const pz = z - Math.sin(yaw) * u;
    v.matter.coldMist(px, pz, 1.1, 2);
    v.hex.burst(px, y + 1.2, pz, 8, { tint: ICE_LIGHT, speed: 2.2, size: 0.032, life: 0.8, outlines: 0.3 });
  }
  v.matter.light(x, y + 1.4, z, 0xbfe8ff, 12, 10, 0.5);
}

/** The blade is laid across, and cold comes off it: the star before the hero, spikes at the feet. */
export function rimeRaise(v: Vfx, p: THREE.Vector3, yaw: number): number {
  const sign = v.sign.raise('frost', ICE_LIGHT, 0.92, 1.25);
  v.aura.raise(0x4ab4ff);
  v.sign.stamp('frost', p.x, p.y + 0.05, p.z, yaw, 1.9, 1.5, ICE_LIGHT, 1);
  v.matter.iceCrown(p.x, p.z, 1.15, 1.75, 0.62, 1.1);
  v.hex.burst(p.x, p.y + 0.5, p.z, 16, { tint: 0xa8e4ff, speed: 2, dy: 0.6, from: 0.5, size: 0.028, life: 0.9 });
  v.matter.light(p.x, p.y + 1.4, p.z, ICE_LIGHT, 8, 7, 0.7);
  return sign;
}

/** It meets a blow: the star rings and splinters of ice fly at whoever struck. */
export function rimeStruck(v: Vfx, sign: number, p: THREE.Vector3, dx: number, dz: number, froze: boolean): void {
  const x = p.x + dx * 1.05;
  const y = p.y + 1.25;
  const z = p.z + dz * 1.05;
  v.sign.strike(sign, froze ? 1.6 : 1);
  v.aura.strike(1);
  _n.set(dx, 0, dz);
  v.kit.spawn('ring', { x, y, z, normal: _n, from: 0.3, to: froze ? 2 : 1.4, duration: 0.36, erode: 0.35, core: 0xffffff, mid: 0x8fdcff, edge: 0x2f78ff, intensity: froze ? 2 : 1.6 });
  for (let i = 0; i < 16; i++) {
    const a = Math.atan2(dx, dz) + rnd(-0.7, 0.7);
    const s = rnd(4, 9);
    v.matter.flakes.spawn({ kind: 'stone', x, y: y + rnd(-0.3, 0.3), z, vx: Math.sin(a) * s, vy: rnd(0.5, 3.5), vz: Math.cos(a) * s, size: rnd(0.05, 0.14), life: rnd(0.7, 1.3), color: 0xcfeefc });
  }
  v.hex.burst(x, y, z, 18, { tint: 0xa8e4ff, speed: 5, dx: dx * 0.8, dz: dz * 0.8, size: 0.028, life: 0.5 });
  v.matter.light(x, y, z, 0xaee4ff, 12, 7, 0.35);
}

export function rimeEnd(v: Vfx, sign: number, p: THREE.Vector3, melted: boolean): void {
  v.sign.end(sign, !melted);
  v.aura.end();
  if (melted) v.matter.splash(p.x, p.y, p.z, 0.9);
  else v.hex.burst(p.x, p.y + 1.1, p.z, 14, { tint: 0xa8e4ff, speed: 2, from: 0.5, size: 0.028, life: 0.7 });
}

export function wheelRaise(v: Vfx, p: THREE.Vector3): void {
  v.wheel.raise();
  v.matter.dustRing(p.x, p.y, p.z, 1.2, 0xb9a57c, 12, 1.1);
  v.matter.light(p.x, p.y + 1.2, p.z, 0x9affd0, 5, 7, 0.5);
}

/** Dust and leaves drawn round with it. */
export function wheelTurn(v: Vfx, p: THREE.Vector3, turn: number, radius: number): void {
  const a = turn * 2.399;
  const x = p.x + Math.sin(a) * radius * 0.85;
  const z = p.z + Math.cos(a) * radius * 0.85;
  v.matter.flakes.spawn({ kind: turn % 2 ? 'reed' : 'petal', x, y: p.y + rnd(0.2, 1.6), z, vx: Math.cos(a) * 5.5, vy: rnd(0.4, 1.6), vz: -Math.sin(a) * 5.5, size: rnd(0.07, 0.12), life: rnd(0.8, 1.3), color: 0xc6dba0 });
  if (turn % 3 === 0) {
    v.matter.volumes.spawn({ sheet: 'puff', x, y: p.y + 0.15, z, vx: Math.cos(a) * 3.4, vy: 0.3, vz: -Math.sin(a) * 3.4, drag: 2, size: 0.35, grow: 0.95, life: 0.7, snap: 1.4, from: 0.2, fadeOut: 0.75, opacity: 0.34, smoke: 0xb9a57c, heat: 0 });
  }
}

/** What it swept off the ground goes round with it now. */
export function wheelCarries(v: Vfx, p: THREE.Vector3, edge: EdgeElement): void {
  v.wheel.carry(CARRY[edge]);
  v.wheel.strike(1);
  v.matter.light(p.x, p.y + 1, p.z, CARRY[edge], 9, 8, 0.6);
}

/** A little of what it carries, thrown off as it turns. */
export function wheelSheds(v: Vfx, p: THREE.Vector3, turn: number, radius: number, edge: EdgeElement): void {
  const a = turn * 2.399;
  const x = p.x + Math.sin(a) * radius * 0.9;
  const y = p.y + rnd(0.3, 1.5);
  const z = p.z + Math.cos(a) * radius * 0.9;
  if (edge === 'solar') v.matter.fireTrail(x, y, z, 0.42);
  else if (edge === 'tide') v.matter.water.spray(x, y, z, 9, { speed: 2.6, spread: 0.4, size: 0.05, dx: Math.cos(a), dz: -Math.sin(a), dy: 0.3 });
  else v.hex.burst(x, y, z, 2, { tint: 0xa8e4ff, speed: 3, dx: Math.cos(a), dz: -Math.sin(a), spread: 0.3, size: 0.026, life: 0.5 });
}

/** A shot caught by the wind and thrown off. */
export function wheelTurned(v: Vfx, x: number, y: number, z: number, dx: number, dz: number): void {
  v.wheel.strike(1);
  _n.set(dx, 0, dz);
  v.kit.spawn('ring', { x, y, z, normal: _n, from: 0.15, to: 0.9, duration: 0.28, erode: 0.35, core: 0xf4fff6, mid: 0x8dffc8, edge: 0x2fbf86, intensity: 1.7 });
  v.hex.burst(x, y, z, 12, { tint: 0x9affd0, speed: 5, dx, dz, spread: 0.4, size: 0.024, life: 0.45 });
  v.matter.light(x, y, z, 0x9affd0, 5, 5, 0.22);
}
