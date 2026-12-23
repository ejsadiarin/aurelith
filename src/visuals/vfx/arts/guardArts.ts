import * as THREE from 'three';
import type { EdgeElement } from '../../../combat/elements/table';
import { hexPane } from '../../../combat/hexCells';
import type { SpellVfx as Vfx } from '../../Vfx';
import { HEX_WHITE } from '../HexLight';
import type { Matter } from '../matter/Matter';
import { edgeCarried, sparks } from './bladeArts';

/**
 * The three guards of #97 as magic (#104): Rune Mirror is a pane of white
 * hexagons that lights up, rings and goes out as light; Tower Guard stands in
 * a golden aura behind the sign of the Hollow Sun; Parry flashes in the colour
 * of what its blade went through. Feet still move dust: that part is matter.
 */
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const DUST = 0x9c8560;
export const GOLD = 0xff9c26;
const MIRROR_SEATS = hexPane(2, 0.4, 0.95, 1.2);

function puff(m: Matter, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, smoke = DUST, opacity = 0.42): void {
  m.volumes.spawn({ sheet: 'puff', x, y, z, vx, vy, vz, drag: 3.2, size, grow: size * rnd(2.2, 3), life: life * rnd(0.8, 1.2), snap: 1.4, from: 0.26, fadeOut: 0.75, opacity, smoke, heat: 0 });
}

const _n = new THREE.Vector3();
const _at = new THREE.Vector3();

/* ---- Parry -------------------------------------------------------------------- */

/** What the blade went through (`EDGES`) colours the whole parry; plain steel is gold and white. */
export const EDGE_LIGHT: Readonly<Record<EdgeElement | 'steel', { core: number; mid: number; edge: number }>> = {
  steel: { core: 0xffffff, mid: 0xffd98a, edge: 0xff9a2e },
  solar: { core: 0xffb648, mid: 0xff5a0c, edge: 0xb81400 },
  tide: { core: 0xf0fcff, mid: 0x4fc6ff, edge: 0x1560d8 },
  frost: { core: 0xffffff, mid: 0xa8ecff, edge: 0x4a8cff },
};

/** The blade snaps up: light runs up it to a star at the tip, and a thin arc stands before the hero while the window is open. */
export function parryRaise(v: Vfx, p: THREE.Vector3, yaw: number, edge: EdgeElement | null): void {
  const c = EDGE_LIGHT[edge ?? 'steel'];
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const x = p.x + ux * 0.62;
  const z = p.z + uz * 0.62;
  v.kit.spawn('beam', { x, y: p.y + 0.55, z, pitch: -Math.PI / 2, from: [0.5, 0.5, 0.2], to: [0.16, 0.16, 1.75], duration: 0.26, erode: 0.55, ...c, intensity: 2.4 });
  v.kit.spawn('arc', { x: p.x, y: p.y + 1.2, z: p.z, yaw, roll: 1.35, from: [0.95, 1, 0.95], to: [1.12, 1, 1.12], duration: 0.3, reveal: 0.35, erode: 0.6, ...c, intensity: 1.6 });
  _n.set(ux, 0, uz);
  v.kit.spawn('ring', { x, y: p.y + 1.2, z, normal: _n, from: 0.95, to: 0.5, duration: 0.18, erode: 0.7, ...c, intensity: 1.8, opacity: 0.8 });
  v.hex.burst(x, p.y + 1.9, z, 7, { tint: c.mid, speed: 1.5, dy: 0.7, size: 0.026, life: 0.4 });
  v.matter.light(x, p.y + 1.4, z, c.mid, 3.5, 5, 0.26);
  for (let i = 0; i < 4; i++) puff(v.matter, p.x - ux * 0.4, p.y + 0.12, p.z - uz * 0.4, -ux * rnd(1, 3) + rnd(-1.5, 1.5), 0.3, -uz * rnd(1, 3) + rnd(-1.5, 1.5), 0.3, 0.5);
}

/** Steel meets the blow: a cross of light, a ring driven out, and what the blade carried bursting off it. */
export function parryStrike(v: Vfx, p: THREE.Vector3, yaw: number, edge: EdgeElement | null): void {
  const c = EDGE_LIGHT[edge ?? 'steel'];
  const m = v.matter;
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const x = p.x + ux * 0.85;
  const y = p.y + 1.25;
  const z = p.z + uz * 0.85;
  _n.set(ux, 0, uz);
  for (const roll of [0.75, -0.75]) {
    v.kit.spawn('arc', { x: p.x + ux * 0.1, y, z: p.z + uz * 0.1, yaw, roll, from: [1.1, 1, 1.1], to: [2.2, 1, 2.2], duration: 0.34, reveal: 0.22, erode: 0.3, ...c, intensity: 1.7 });
  }
  v.kit.spawn('ring', { x, y, z, normal: _n, from: 0.3, to: 2.1, duration: 0.36, erode: 0.3, ...c, intensity: 1.7 });
  v.kit.spawn('ring', { x, y, z, normal: _n, from: 0.2, to: 1.1, duration: 0.5, delay: 0.05, erode: 0.4, ...c, intensity: 1.5 });
  v.kit.spawn('disc', { x, y, z, normal: _n, from: 0.5, to: 1.5, duration: 0.16, ...c, intensity: 1.8 });
  v.hex.burst(x, y, z, 26, { tint: c.mid, speed: 6, dx: ux * 0.7, dz: uz * 0.7, dy: 0.25, size: 0.032, life: 0.55 });
  sparks(m, x, y, z, 1.6);
  m.light(x, y, z, c.mid, 16, 9, 0.4);
  m.dustRing(p.x, p.y, p.z, 0.75, DUST, 9, 1);
  if (edge) edgeCarried(m, edge, x + ux * 0.4, y, z + uz * 0.4, yaw);
}

/* ---- Rune Mirror ----------------------------------------------------------------- */

/** The pane lights up from its middle. Returns its panel. */
export function mirrorRaise(v: Vfx, p: THREE.Vector3, yaw: number): number {
  const x = p.x + Math.sin(yaw);
  const z = p.z + Math.cos(yaw);
  v.matter.light(x, p.y + 1.2, z, 0xcfe4ff, 6, 6, 0.6);
  return v.hex.raise(MIRROR_SEATS, p, yaw, { tint: HEX_WHITE, from: [0, 1.2, 0.95], speed: 14 });
}

/** Something runs into it: the cell burns white and the flare runs out through the rest. */
export function mirrorStrike(v: Vfx, panel: number, x: number, y: number, z: number, yaw: number): void {
  v.hex.strike(panel, x, y, z, 1.05);
  _n.set(Math.sin(yaw), 0, Math.cos(yaw));
  v.kit.spawn('ring', { x: x + _n.x * 0.15, y, z: z + _n.z * 0.15, normal: _n, from: 0.15, to: 1.35, duration: 0.34, erode: 0.35, core: 0xffffff, mid: 0xbcd8ff, edge: 0x5a90ff, intensity: 1.5 });
  v.hex.burst(x, y, z, 20, { tint: HEX_WHITE, speed: 4, dx: _n.x * 0.8, dz: _n.z * 0.8, outlines: 0.3, size: 0.03, life: 0.6 });
  v.kit.distort(x, y, z, 0.18);
  v.matter.light(x, y, z, 0xdcebff, 11, 7, 0.34);
}

/** The returned shot lands. */
export function mirrorLand(v: Vfx, p: THREE.Vector3): void {
  v.hex.burst(p.x, p.y, p.z, 22, { tint: HEX_WHITE, speed: 4.6, outlines: 0.35, size: 0.034, life: 0.65 });
  _n.set(0, 1, 0);
  v.kit.spawn('orb', { x: p.x, y: p.y, z: p.z, from: 0.2, to: 0.95, duration: 0.24, erode: 0.3, core: 0xffffff, mid: 0xd4e8ff, edge: 0x7aa8ff, intensity: 2.4 });
  v.matter.light(p.x, p.y, p.z, 0xdcebff, 9, 6, 0.3);
}

/* ---- Tower Guard ------------------------------------------------------------------- */

const SIGN_AHEAD = 1.02;
const SIGN_HEIGHT = 1.22;

/** The sign before the shield, the aura and the light under every step, for as long as the shield is up. */
export class TowerLight {
  private sign = -1;
  private motes = 0;
  /** Rest before the next ring: a flurry must not white out. */
  private rest = 0;
  private strode = 0;
  private side = 1;
  private readonly last = new THREE.Vector3();

  constructor(private readonly v: Vfx) {}

  raise(p: THREE.Vector3, yaw: number): void {
    const v = this.v;
    this.sign = v.sign.raise('sun', GOLD, 0.78, 1.25);
    v.aura.raise(GOLD);
    v.sign.stamp('sun', p.x, p.y + 0.05, p.z, yaw, 1.5, 1.1, GOLD, 1);
    v.matter.light(p.x, p.y + 1.4, p.z, GOLD, 9, 8, 0.6);
    v.matter.dustRing(p.x, p.y, p.z, 0.6, DUST, 8, 0.9);
    v.hex.burst(p.x, p.y + 0.3, p.z, 16, { tint: GOLD, speed: 1.6, dy: 1.1, spread: 0.8, from: 0.4, size: 0.028, rise: 1.2, life: 0.9 });
    this.last.copy(p);
    this.strode = 0;
    this.motes = 0;
    this.place(p, yaw);
  }

  private place(p: THREE.Vector3, yaw: number): void {
    this.v.sign.place(this.sign, p.x + Math.sin(yaw) * SIGN_AHEAD, p.y + SIGN_HEIGHT, p.z + Math.cos(yaw) * SIGN_AHEAD, yaw);
    this.v.aura.place(p);
  }

  /** `ground`: the height under a point. */
  update(dt: number, p: THREE.Vector3, yaw: number, ground: (x: number, z: number) => number): void {
    const v = this.v;
    this.place(p, yaw);
    this.rest -= dt;
    const dx = p.x - this.last.x;
    const dz = p.z - this.last.z;
    const moved = Math.hypot(dx, dz);
    this.strode += moved;
    this.last.copy(p);
    if (this.strode > 0.62) {
      // The paladin's walk: each foot leaves the sign, burning, on the ground.
      this.strode = 0;
      this.side = -this.side;
      const x = p.x + Math.cos(yaw) * 0.17 * this.side;
      const z = p.z - Math.sin(yaw) * 0.17 * this.side;
      const y = Math.max(ground(x, z), p.y - 0.3) + 0.05;
      v.sign.stamp('sun', x, y, z, Math.atan2(dx, dz), 0.46, 1.7, GOLD, 1.3);
      v.hex.burst(x, y, z, 7, { tint: GOLD, speed: 0.8, dy: 1, spread: 0.7, size: 0.024, rise: 1.4, life: 0.8 });
      v.matter.light(x, y + 0.35, z, GOLD, 4, 3.4, 0.5);
    }
    this.motes -= dt;
    if (this.motes <= 0) {
      this.motes = 0.05;
      const a = Math.random() * Math.PI * 2;
      v.hex.burst(p.x + Math.sin(a) * 0.62, p.y + rnd(0.05, 1.1), p.z + Math.cos(a) * 0.62, 1, { tint: GOLD, speed: 0.25, dy: 1.5, spread: 0.6, size: 0.024, rise: 1.7, life: 0.9 });
    }
  }

  /** A blow on the shield runs through the sign and the aura. */
  strike(p: THREE.Vector3, yaw: number, heavy: boolean, perfect: boolean): void {
    const v = this.v;
    const m = v.matter;
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    const x = p.x + ux * SIGN_AHEAD;
    const y = p.y + SIGN_HEIGHT;
    const z = p.z + uz * SIGN_AHEAD;
    const strong = perfect || heavy;
    v.sign.strike(this.sign, strong ? 1.6 : 1);
    v.aura.strike(strong ? 1.4 : 0.8);
    _n.set(ux, 0, uz);
    const c = { core: 0xffffff, mid: 0xffd27a, edge: 0xff8a1e };
    if (this.rest <= 0) v.kit.spawn('ring', { x: x + ux * 0.08, y, z: z + uz * 0.08, normal: _n, from: 0.4, to: strong ? 2.2 : 1.5, duration: 0.4, erode: 0.35, ...c, intensity: strong ? 2 : 1.6 });
    v.hex.burst(x, y, z, strong ? 26 : 14, { tint: GOLD, speed: 5, dx: ux * 0.8, dz: uz * 0.8, dy: 0.2, size: 0.03, life: 0.5 });
    sparks(m, x - ux * 0.25, p.y + 1.1, z - uz * 0.25, perfect ? 1.7 : heavy ? 1.3 : 0.85);
    m.light(x, y, z, GOLD, strong ? 14 : 8, 8, 0.36);
    this.rest = 0.2;
    const n = heavy ? 9 : 4;
    for (let i = 0; i < n; i++) {
      const a = yaw + Math.PI + rnd(-0.8, 0.8);
      puff(m, p.x + Math.sin(a) * 0.35, p.y + 0.14, p.z + Math.cos(a) * 0.35, Math.sin(a) * rnd(2.5, 5.5), rnd(0.3, 1.2), Math.cos(a) * rnd(2.5, 5.5), heavy ? 0.55 : 0.35, 0.8);
    }
    if (perfect) v.sign.stamp('sun', p.x, p.y + 0.06, p.z, yaw, 2.1, 0.8, GOLD, 1.2);
  }

  /** `broken`: the guard gave way: the sign is thrown wide and the aura torn off. */
  end(p: THREE.Vector3, yaw: number, broken: boolean): void {
    const v = this.v;
    if (this.sign < 0) return;
    v.sign.end(this.sign, broken);
    v.aura.end();
    this.sign = -1;
    v.hex.burst(p.x + Math.sin(yaw) * SIGN_AHEAD, p.y + SIGN_HEIGHT, p.z + Math.cos(yaw) * SIGN_AHEAD, broken ? 40 : 12, { tint: GOLD, speed: broken ? 5 : 1.4, dy: 0.3, size: 0.034, life: 0.8, from: 0.3 });
    if (!broken) return;
    _at.copy(p);
    v.matter.light(p.x, p.y + 1.2, p.z, 0xff8a3a, 12, 8, 0.4);
    v.matter.dustRing(p.x, p.y, p.z, 0.9, DUST, 10, 1);
  }

  /** The run ended: nothing to show. */
  drop(): void {
    this.sign = -1;
  }
}
