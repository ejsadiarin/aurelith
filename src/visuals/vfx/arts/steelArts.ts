import type * as THREE from 'three';
import type { WeaponFamily } from '../../../game/builds';
import type { LineSpawn, ScarSpawn } from '../matter/Steel';
import type { Matter } from '../matter/Matter';

/**
 * The steel in the blade skills and the parry (#109): light on an edge, hard
 * thin lines, sparks that fall, and what the blow leaves in the ground. No
 * glow: every mark is a line, a fleck or a cut. Dust, stone and petals stay
 * with `bladeArts`.
 */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const WHITE = 0xf2f6fa;
const COLD = 0xc4d4e0;
export const WARM_STEEL = 0xffcf8a;

/** Whatever holds the blades: the hero's rig. */
export interface SteelRig {
  tip: THREE.Object3D | null;
  offTip: THREE.Object3D | null;
}

const _line: LineSpawn = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, tail: 0, head: 0, life: 0, color: 0 };
const _scar: ScarSpawn = { x0: 0, z0: 0, x1: 0, z1: 0, width: 0, life: 0 };

/** Light runs up the blade (both, for a pair) and stands on the point. */
export function bladeGlint(m: Matter, rig: SteelRig | null | undefined, life = 0.22, width = 0.05, star = 0.5, color = WHITE): void {
  for (const tip of [rig?.tip, rig?.offTip]) if (tip?.parent) m.steel.glint(tip.parent, tip, life, width, color, 2.4, star);
}

/** A cut standing in the air: out from its middle both ways along (dx, dy, dz), pointed at both ends. */
export function cutLine(m: Matter, x: number, y: number, z: number, dx: number, dy: number, dz: number, half: number, width: number, life: number, color = WHITE, heat = 2, delay = 0): void {
  const o = _line;
  for (const s of [-1, 1]) {
    o.ax = o.ax1 = x;
    o.ay = o.ay1 = y;
    o.az = o.az1 = z;
    o.bx = x + dx * s * half * 0.4;
    o.by = y + dy * s * half * 0.4;
    o.bz = z + dz * s * half * 0.4;
    o.bx1 = x + dx * s * half;
    o.by1 = y + dy * s * half;
    o.bz1 = z + dz * s * half;
    o.tail = width;
    o.head = 0;
    o.life = life;
    o.delay = delay;
    o.color = color;
    o.heat = heat;
    o.cover = 0.8;
    m.steel.line(o);
  }
}

/** A thrust or a flick: a needle that shoots from A to B, its tail following to `follow` of the way. */
export function needle(m: Matter, ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, life: number, color = WHITE, heat = 2, delay = 0, follow = 0.45): void {
  const o = _line;
  o.ax = ax;
  o.ay = ay;
  o.az = az;
  o.bx = ax + (bx - ax) * 0.2;
  o.by = ay + (by - ay) * 0.2;
  o.bz = az + (bz - az) * 0.2;
  o.ax1 = ax + (bx - ax) * follow;
  o.ay1 = ay + (by - ay) * follow;
  o.az1 = az + (bz - az) * follow;
  o.bx1 = bx;
  o.by1 = by;
  o.bz1 = bz;
  o.tail = 0;
  o.head = width;
  o.life = life;
  o.delay = delay;
  o.color = color;
  o.heat = heat;
  o.cover = 0.75;
  m.steel.line(o);
}

function scar(m: Matter, x0: number, z0: number, x1: number, z1: number, width: number, life: number, run: number, bow = 0, delay = 0, depth = 0.88): void {
  const o = _scar;
  o.x0 = x0;
  o.z0 = z0;
  o.x1 = x1;
  o.z1 = z1;
  o.width = width;
  o.life = life;
  o.run = run;
  o.bow = bow;
  o.delay = delay;
  o.depth = depth;
  o.open = undefined;
  m.steel.scar(o);
}

/** The mark a sweeping blade leaves: an arc `r` before (x, z), cut from one side to the other (`side` 1 starts on the right hand's side of +yaw). */
export function sweptScar(m: Matter, x: number, z: number, yaw: number, r: number, half: number, width: number, life = 5, run = 0.08, side = 1): void {
  const a = yaw - half * side;
  const b = yaw + half * side;
  scar(m, x + Math.sin(a) * r, z + Math.cos(a) * r, x + Math.sin(b) * r, z + Math.cos(b) * r, width, life, run, -side * r * (1 - Math.cos(half)));
}

/** A straight one, `from` to `to` metres ahead, `turn` off the yaw about its middle. */
export function straightScar(m: Matter, x: number, z: number, yaw: number, from: number, to: number, width: number, life = 5, run = 0.06, turn = 0): void {
  const mid = (from + to) / 2;
  const h = (to - from) / 2;
  const cx = x + Math.sin(yaw) * mid;
  const cz = z + Math.cos(yaw) * mid;
  const dx = Math.sin(yaw + turn) * h;
  const dz = Math.cos(yaw + turn) * h;
  scar(m, cx - dx, cz - dz, cx + dx, cz + dz, width, life, run);
}

/** The ground splits outward from a blow, each crack with a fork. */
export function cracks(m: Matter, x: number, z: number, n: number, r: number, width: number, life = 6): void {
  const turn = Math.random() * TAU;
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * TAU + rnd(-0.25, 0.25);
    const l = r * rnd(0.6, 1);
    const ex = x + Math.sin(a) * l;
    const ez = z + Math.cos(a) * l;
    scar(m, x + Math.sin(a) * 0.15, z + Math.cos(a) * 0.15, ex, ez, width * rnd(0.8, 1.2), life, 0.08, rnd(-0.22, 0.22) * l);
    const b = a + (i % 2 ? 1 : -1) * rnd(0.5, 0.9);
    const k = rnd(0.45, 0.65);
    const fx = x + (ex - x) * k;
    const fz = z + (ez - z) * k;
    scar(m, fx, fz, fx + Math.sin(b) * l * 0.45, fz + Math.cos(b) * l * 0.45, width * 0.6, life, 0.05, 0, 0.05);
  }
}

/** A shaft whirled in front of the body: two thin arcs chasing each other round. */
export function steelWheel(m: Matter, x: number, y: number, z: number, yaw: number, r: number, width: number, seconds: number, color: number): void {
  const n = 22;
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const o = _line;
  o.ax1 = o.ay1 = o.az1 = o.bx1 = o.by1 = o.bz1 = undefined;
  o.color = color;
  o.heat = 1.7;
  o.cover = 0.6;
  o.life = 0.16;
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < n; i++) {
      const a = arm * Math.PI + (i / n) * TAU * 0.8;
      const b = arm * Math.PI + ((i + 1) / n) * TAU * 0.8;
      o.ax = x + rx * Math.cos(a) * r;
      o.ay = y + Math.sin(a) * r;
      o.az = z + rz * Math.cos(a) * r;
      o.bx = x + rx * Math.cos(b) * r;
      o.by = y + Math.sin(b) * r;
      o.bz = z + rz * Math.cos(b) * r;
      // Thickest where the shaft is now.
      o.tail = width * (0.25 + (0.75 * i) / n);
      o.head = width * (0.25 + (0.75 * (i + 1)) / n);
      o.delay = (i / n) * seconds;
      m.steel.line(o);
    }
  }
}

/** Short lines drawn in to a point: what was struck, taken into the steel. */
function drawnIn(m: Matter, x: number, y: number, z: number, n: number, r: number, width: number, life: number, color: number, yaw: number, half: number): void {
  const o = _line;
  for (let i = 0; i < n; i++) {
    const a = yaw + rnd(-half, half);
    const up = rnd(-0.5, 0.9);
    const far = r * rnd(0.7, 1.15);
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    o.ax = x + dx * far;
    o.ay = y + up * far * 0.7;
    o.az = z + dz * far;
    o.bx = x + dx * far * 0.75;
    o.by = y + up * far * 0.52;
    o.bz = z + dz * far * 0.75;
    o.ax1 = x + dx * far * 0.3;
    o.ay1 = y + up * far * 0.2;
    o.az1 = z + dz * far * 0.3;
    o.bx1 = x;
    o.by1 = y;
    o.bz1 = z;
    o.tail = 0;
    o.head = width * rnd(0.7, 1.2);
    o.life = life * rnd(0.8, 1.2);
    o.delay = i * 0.012;
    o.color = color;
    o.heat = 1.9;
    o.cover = 0.6;
    m.steel.line(o);
  }
}

/* ---- What a blow does to a body ------------------------------------------------ */

/** Tilt of the cut across the body, half its length (m), its width, and the sparks it throws. */
const BITES: Readonly<Record<string, { roll: number; half: number; width: number; sparks: number; speed: number }>> = {
  stillwater: { roll: 0.04, half: 1.9, width: 0.07, sparks: 34, speed: 13 },
  petal: { roll: Math.PI / 2, half: 1.7, width: 0.1, sparks: 30, speed: 10 },
  reed: { roll: 0.5, half: 0.85, width: 0.045, sparks: 9, speed: 9 },
  crescendo: { roll: 0.78, half: 0.95, width: 0.045, sparks: 7, speed: 9 },
  oath: { roll: 0.62, half: 1.7, width: 0.09, sparks: 30, speed: 11 },
  sunder: { roll: Math.PI / 2, half: 1.4, width: 0.08, sparks: 18, speed: 9 },
  stonebreaker: { roll: 0.08, half: 1.5, width: 0.08, sparks: 26, speed: 11 },
  shieldrush: { roll: 0.3, half: 0, width: 0, sparks: 20, speed: 9 },
  heron: { roll: 0, half: 0, width: 0, sparks: 26, speed: 13 },
};

/** The steel goes through: a line across the near side of the body, and sparks out the far one. `heavy`: not one of a flurry. */
export function steelBite(m: Matter, id: string, x: number, y: number, z: number, radius: number, yaw: number, heavy: boolean, beat: number): void {
  const b = BITES[id];
  if (!b) return;
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const flurry = !heavy && (id === 'reed' || id === 'crescendo');
  const roll = flurry ? (beat % 2 ? 1 : -1) * rnd(0.3, 0.95) : b.roll;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const grow = heavy && (id === 'reed' || id === 'crescendo') ? 1.7 : 1;
  if (b.half > 0) {
    const nx = x - ux * (radius + 0.12);
    const nz = z - uz * (radius + 0.12);
    cutLine(m, nx, y, nz, uz * c, s, -ux * c, b.half * grow, b.width * grow, flurry ? 0.16 : 0.26);
    // Struck from behind them, back towards the camera: it comes out on this side.
    if (id === 'petal') cutLine(m, x + ux * (radius + 0.12), y, z + uz * (radius + 0.12), 0, 1, 0, b.half, b.width, 0.3);
    if (id === 'crescendo' && heavy) cutLine(m, nx, y, nz, uz * c, -s, -ux * c, b.half * grow, b.width * grow, 0.26);
  }
  // The point comes out behind them.
  if (id === 'heron') m.steel.flare(x + ux * (radius + 0.2), y, z + uz * (radius + 0.2), yaw, 0.35, 1.5, 0.07, 0.28, WHITE, 2.4, 0.7);
  const way = beat % 2 ? 1 : -1;
  m.steel.fan(x + ux * radius * 0.6, y + 0.1, z + uz * radius * 0.6, ux + uz * c * 0.7 * way, 0.45, uz - ux * c * 0.7 * way, Math.round(b.sparks * grow), b.speed, flurry ? 0.5 : 0.42, 0.024, flurry ? 0.5 : 0.85);
}

/* ---- Parry --------------------------------------------------------------------- */

interface ParryLook {
  /** Where the blades meet over the feet (m), and the tilt of the flare there. */
  height: number;
  tilt: number;
  reach: number;
  width: number;
  cross: number;
  sparks: number;
  speed: number;
  spread: number;
  /** Dust under the feet, 1 = a longsword's. */
  dust: number;
}

const PARRIES: Readonly<Partial<Record<WeaponFamily, ParryLook>>> = {
  katana: { height: 1.3, tilt: 0.85, reach: 2.7, width: 0.05, cross: 0.4, sparks: 58, speed: 15, spread: 0.24, dust: 0.8 },
  longsword: { height: 1.25, tilt: 0.62, reach: 2.1, width: 0.09, cross: 0.62, sparks: 64, speed: 11, spread: 0.45, dust: 1 },
  greataxe: { height: 0.95, tilt: 0.12, reach: 2.6, width: 0.13, cross: 0.45, sparks: 90, speed: 12, spread: 0.6, dust: 1.7 },
  twinblades: { height: 1.25, tilt: Math.PI / 4, reach: 2, width: 0.06, cross: 1, sparks: 76, speed: 12, spread: 0.26, dust: 0.9 },
  // Wood: no sparks, `parryMeet` throws splinters instead.
  bow: { height: 1.25, tilt: 0.7, reach: 1.5, width: 0.04, cross: 0.5, sparks: 0, speed: 0, spread: 0, dust: 0.9 },
  spear: { height: 1.2, tilt: 0, reach: 1.7, width: 0.05, cross: 1, sparks: 60, speed: 11, spread: 0.4, dust: 0.8 },
};
export const parryLook = (family: WeaponFamily): ParryLook => PARRIES[family] ?? PARRIES.longsword!;

/** The guard snaps up: a glint, and one short edge of moved air where the weapon went. */
export function parryGuard(m: Matter, family: WeaponFamily, rig: SteelRig | null | undefined, x: number, y: number, z: number, yaw: number, color: number): void {
  bladeGlint(m, rig, 0.17, 0.05, 0.45, color);
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  if (family === 'spear') {
    steelWheel(m, x + ux * 0.6, y + 1.15, z + uz * 0.6, yaw, 0.95, 0.022, 0.13, color);
    return;
  }
  const look = parryLook(family);
  const heavy = family === 'greataxe';
  for (const side of family === 'twinblades' ? [-1, 1] : [1]) {
    m.edges.blade({ x: x - ux * 0.2, y: y + look.height, z: z - uz * 0.2, yaw, roll: side * (look.tilt + 0.35), size: heavy ? 1.1 : 0.85, grow: heavy ? 1.45 : 1.15, life: heavy ? 0.24 : 0.18, sweep: 0.45, color: COLD, edge: 0.7 });
  }
}

/** #218: a stave takes the blow: bark and dust fly off it, and the air is knocked aside. */
function splinters(m: Matter, x: number, y: number, z: number, ux: number, uz: number): void {
  m.steel.hoop(x, y, z, Math.atan2(ux, uz), 0.2, 1.7, 0.02, 0.24, COLD, 1.3);
  for (let i = 0; i < 16; i++) {
    const out = rnd(-4, 4);
    m.flakes.spawn({ kind: 'reed', x, y, z, vx: uz * out - ux * rnd(0, 2), vy: rnd(1, 4.5), vz: -ux * out - uz * rnd(0, 2), size: rnd(0.1, 0.26), life: rnd(0.6, 1.2), color: i % 2 ? 0xa98a5e : 0xd8c79a });
  }
  for (let i = 0; i < 8; i++) {
    const out = rnd(-4, 4);
    m.volumes.spawn({ sheet: 'puff', x, y, z, vx: uz * out + ux * 2, vy: rnd(-0.5, 2), vz: -ux * out + uz * 2, drag: 4, size: 0.15, grow: 0.42, life: rnd(0.3, 0.55), snap: 1.4, from: 0.3, fadeOut: 0.7, opacity: 0.55, smoke: 0xdce8df, heat: 0 });
  }
}

/** Steel meets the blow: the flare, the sparks the way that weapon throws them, and the feet of both dug in. `foe` null: a shot. */
export function parryMeet(m: Matter, family: WeaponFamily, x: number, y: number, z: number, yaw: number, foe: { x: number; z: number } | null, color: number): void {
  const look = parryLook(family);
  const { steel } = m;
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  // Across the body, to the hero's left.
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const px = x + ux * 0.9;
  const py = y + look.height;
  const pz = z + uz * 0.9;
  const c = Math.cos(look.tilt);
  const s = Math.sin(look.tilt);
  steel.flare(px, py, pz, yaw, look.tilt, look.reach, look.width, 0.3, color, 2.6, look.cross);
  steel.hoop(px, py, pz, yaw, 0.25, look.reach * 0.8, 0.014, 0.2, COLD, 0.9);
  const n = look.sparks;
  const fan = (dx: number, dy: number, dz: number, share: number): void => steel.fan(px, py, pz, dx, dy, dz, Math.round(n * share), look.speed, look.spread, 0.027, 0.95);
  if (family === 'bow') splinters(m, px, py, pz, ux, uz);
  else if (family === 'twinblades') for (const way of [-1, 1]) fan(rx * way - ux * 0.15, 0.85, rz * way - uz * 0.15, 0.5);
  else if (family === 'spear') {
    // Thrown off the turning shaft, all round.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      fan(rx * Math.cos(a), Math.sin(a), rz * Math.cos(a), 1 / 6);
    }
  } else {
    // Most run off along the edge, the rest back over the shoulder.
    fan(rx * c + ux * 0.15, s + 0.15, rz * c + uz * 0.15, 0.6);
    fan(-rx * c - ux * 0.2, -s * 0.2 + 0.35, -rz * c - uz * 0.2, 0.4);
  }
  for (const side of [-0.17, 0.17]) {
    straightScar(m, x + rx * side, z + rz * side, yaw, -0.75, 0.45, 0.06 * (0.7 + look.dust * 0.3), 5, 0.12);
    if (foe) straightScar(m, foe.x + rx * side * 1.5, foe.z + rz * side * 1.5, yaw, 0, 1.5, 0.075, 5, 0.16);
  }
  if (family === 'greataxe') cracks(m, x + ux * 0.5, z + uz * 0.5, 6, 2.1, 0.09);
}

/* ---- Stillwater ------------------------------------------------------------------- */

/** The hand on the hilt: one star, one thin ring that slides out and stops. */
export function stillSteel(m: Matter, hilt: THREE.Vector3, x: number, y: number, z: number, yaw: number): void {
  m.steel.flare(hilt.x, hilt.y, hilt.z, yaw, 0.3, 0.75, 0.035, 0.32, WHITE, 2.2, 0.5);
  m.steel.hoop(x, y + 0.07, z, yaw, 0.35, 2, 0.02, 0.85, COLD, 0.9, true);
}

/** One level line, all the way out. */
export function stillCutSteel(m: Matter, x: number, y: number, z: number, yaw: number, reach: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  cutLine(m, x + ux * 1.7, y + 1.08, z + uz * 1.7, uz, 0.03, -ux, 4.4, 0.06, 0.4, WHITE, 2.4);
  needle(m, x + ux * 0.8, y + 1.08, z + uz * 0.8, x + ux * reach, y + 1.08, z + uz * reach, 0.05, 0.4, WHITE, 2.2, 0, 0.1);
  sweptScar(m, x, z, yaw, 3.6, 0.85, 0.13, 6, 0.05, -1);
}

/* ---- Falling Petal ------------------------------------------------------------------ */

/** Straight down: the line stands over the cut, sparks off the ground where it stopped. */
export function petalSteel(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const px = x + ux * 1.3;
  const pz = z + uz * 1.3;
  needle(m, px - ux * 0.5, y + 4.4, pz - uz * 0.5, px, y + 0.05, pz, 0.085, 0.3, WHITE, 2.4, 0, 0.05);
  m.steel.fan(px, y + 0.12, pz, ux * 0.5, 0.8, uz * 0.5, 34, 10, 0.55, 0.026, 0.9);
  straightScar(m, x, z, yaw, 0.5, 3.7, 0.15, 6.5, 0.06);
}

/* ---- Reed Storm ----------------------------------------------------------------------- */

/** One cut: thin needles across the cone, and a tick in the ground. */
export function reedSteel(m: Matter, x: number, y: number, z: number, yaw: number, roll: number, range: number, i: number): void {
  const way = i % 2 ? 1 : -1;
  const n = 2 + (i % 2);
  for (let k = 0; k < n; k++) {
    const d = range * rnd(0.42, 0.72);
    const a = yaw + rnd(-0.16, 0.16);
    const cx = x + Math.sin(a) * d;
    const cz = z + Math.cos(a) * d;
    const h = y + rnd(0.75, 1.55);
    const l = rnd(1.1, 1.8);
    const c = Math.cos(roll) * l * way;
    const s = Math.sin(roll) * l * way;
    needle(m, cx - Math.cos(yaw) * c, h - s, cz + Math.sin(yaw) * c, cx + Math.cos(yaw) * c, h + s, cz - Math.sin(yaw) * c, 0.042, 0.18, WHITE, 2.2, k * 0.015, 0.3);
  }
  const a = yaw + rnd(-0.45, 0.45);
  straightScar(m, x + Math.sin(a) * range * rnd(0.4, 0.75), z + Math.cos(a) * range * rnd(0.4, 0.75), yaw + Math.PI / 2, -0.4, 0.4, 0.05, 3.5, 0.03, rnd(-0.7, 0.7));
}

/** The last: a fan of needles out of the hand, one wide sweep in the ground. */
export function reedLastSteel(m: Matter, x: number, y: number, z: number, yaw: number, range: number): void {
  for (let i = 0; i < 9; i++) {
    const a = yaw + ((i - 4) / 4) * 0.72 + rnd(-0.04, 0.04);
    const r = range * rnd(1, 1.35);
    needle(m, x + Math.sin(a) * 1.1, y + 1.05, z + Math.cos(a) * 1.1, x + Math.sin(a) * r, y + rnd(0.5, 1.7), z + Math.cos(a) * r, 0.045, 0.3, WHITE, 2, Math.abs(i - 4) * 0.008, 0.35);
  }
  sweptScar(m, x, z, yaw, range * 0.86, 0.72, 0.14, 6, 0.07);
}

/* ---- Heron Vault ------------------------------------------------------------------------- */

/** The shaft bites. */
export function heronBiteGround(m: Matter, x: number, y: number, z: number, yaw: number): void {
  m.steel.flare(x, y + 0.16, z, yaw, 0.4, 0.7, 0.04, 0.2, WHITE, 2.2, 0.7);
  m.steel.fan(x, y + 0.08, z, 0, 1, 0, 14, 6, 0.8, 0.022, 0.6);
}

/** A thread of light off the point as it goes over; `was` moves on. */
export function heronStreak(m: Matter, was: THREE.Vector3, tip: THREE.Vector3): void {
  const o = _line;
  o.ax = o.ax1 = was.x;
  o.ay = o.ay1 = was.y;
  o.az = o.az1 = was.z;
  o.bx = o.bx1 = tip.x;
  o.by = o.by1 = tip.y;
  o.bz = o.bz1 = tip.z;
  o.tail = o.head = 0.03;
  o.life = 0.3;
  o.delay = 0;
  o.color = COLD;
  o.heat = 1.6;
  o.cover = 0.55;
  m.steel.line(o);
  was.copy(tip);
}

/** The thrust: one hard line, the air driven off it in rings that grow, a long cut under it. */
export function heronSteel(m: Matter, x: number, y: number, z: number, yaw: number, reach: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  needle(m, x + ux * 0.7, y + 1.1, z + uz * 0.7, x + ux * (reach + 0.8), y + 0.95, z + uz * (reach + 0.8), 0.085, 0.32, WHITE, 2.6, 0, 0.12);
  for (let i = 0; i < 3; i++) {
    const d = 1.7 + i * 1.25;
    m.steel.hoop(x + ux * d, y + 1.05, z + uz * d, yaw, 0.12, 0.45 + i * 0.32, 0.016, 0.2 + i * 0.05, COLD, 1.1);
  }
  m.steel.flare(x + ux * reach, y + 0.96, z + uz * reach, yaw, 0.35, 0.95, 0.05, 0.22, WHITE, 2.4, 0.7);
  straightScar(m, x, z, yaw, 0.9, reach + 1.2, 0.1, 6, 0.08);
}

/* ---- Crescendo ------------------------------------------------------------------------------ */

/** One running cut; `u` 0–1 how far into it: more light and more sparks. */
export function crescendoSteel(m: Matter, x: number, y: number, z: number, yaw: number, right: boolean, u: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = right ? 1 : -1;
  const l = 1.15 + u * 0.6;
  const c = Math.cos(0.7) * l;
  const h = Math.sin(0.7) * l;
  const cx = x + ux * 1.5;
  const cz = z + uz * 1.5;
  needle(m, cx + uz * c * s, y + 1.1 + h, cz - ux * c * s, cx - uz * c * s, y + 1.1 - h * 0.85, cz + ux * c * s, 0.04 + u * 0.035, 0.19, WHITE, 1.7 + u, 0, 0.2);
  m.steel.fan(cx, y + 0.9, cz, -uz * s + ux * 0.5, 0.25, ux * s + uz * 0.5, Math.round(4 + u * 14), 8 + u * 5, 0.35, 0.022, 0.6);
}

/** Both blades through at once. */
export function crescendoEndSteel(m: Matter, x: number, y: number, z: number, yaw: number, range: number, u: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const cx = x + ux * 1.7;
  const cz = z + uz * 1.7;
  const s = 0.85 + u * 0.4;
  m.steel.flare(cx, y + 1.2, cz, yaw, Math.PI / 4, 2.7 * s, 0.09 * s, 0.32, WHITE, 2.5, 1);
  for (const way of [-1, 1]) {
    m.steel.fan(cx, y + 1.1, cz, uz * way + ux * 0.6, 0.5, -ux * way + uz * 0.6, Math.round(16 + u * 26), 11 + u * 4, 0.32, 0.026, 0.9);
    straightScar(m, x, z, yaw, 0.6, range + 0.9, 0.13, 6, 0.06, way * 0.5);
  }
}

/* ---- Shield Rush ------------------------------------------------------------------------------- */

/** The shield comes up: it catches the light. */
export function rushBrace(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const px = x + Math.sin(yaw) * 0.55;
  const pz = z + Math.cos(yaw) * 0.55;
  m.steel.flare(px, y + 1.35, pz, yaw, 1.2, 0.95, 0.045, 0.24, WARM_STEEL, 2.2, 0.55);
}

/** One beat of the run: what the feet plough from (x0, z0) to (x1, z1); `along` is how far into the run it is (m). */
export function rushFurrow(m: Matter, x0: number, z0: number, x1: number, z1: number, along: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  if (len < 0.05) return;
  const o = _scar;
  const rx = ((z1 - z0) / len) * 0.27;
  const rz = (-(x1 - x0) / len) * 0.27;
  for (const side of [-1, 1]) {
    o.x0 = x0 + rx * side;
    o.z0 = z0 + rz * side;
    o.x1 = x1 + rx * side;
    o.z1 = z1 + rz * side;
    o.width = 0.12;
    o.life = 5;
    o.run = o.delay = 0;
    o.bow = 0;
    o.depth = 0.8;
    o.open = along + side * 7 + 9;
    m.steel.scar(o);
  }
}

/** The shield meets something: `wall`, and it has nowhere to go. */
export function rushSlamSteel(m: Matter, x: number, y: number, z: number, yaw: number, wall: boolean): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const px = x - ux * 0.25;
  const pz = z - uz * 0.25;
  m.steel.flare(px, y + 1.15, pz, yaw, 0.35, wall ? 2.5 : 1.4, wall ? 0.11 : 0.07, wall ? 0.28 : 0.2, WARM_STEEL, 2.4, 0.7);
  m.steel.hoop(px, y + 1.1, pz, yaw, 0.35, wall ? 2.1 : 1.3, 0.018, 0.22, COLD, 0.9);
  for (const way of [-1, 1]) m.steel.fan(px, y + 1.15, pz, uz * way - ux * 0.45, 0.4, -ux * way - uz * 0.45, wall ? 34 : 14, wall ? 12 : 9, 0.4, 0.026, 0.9);
  if (wall) cracks(m, x, z, 8, 2.6, 0.12);
}

/** Something stopped on the shield. */
export function shieldRing(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.steel.flare(x, y, z, yaw, 0.5, 1.2, 0.055, 0.18, WARM_STEEL, 2.3, 0.6);
  m.steel.fan(x, y, z, -ux * 0.2, 0.7, -uz * 0.2, 22, 9, 0.9, 0.024, 0.7);
}

/* ---- Oath's Answer --------------------------------------------------------------------------------- */

/** The point goes into the ground before the feet. */
export function oathStand(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const px = x + Math.sin(yaw) * 0.55;
  const pz = z + Math.cos(yaw) * 0.55;
  m.steel.flare(px, y + 0.2, pz, yaw, 0.2, 0.75, 0.04, 0.22, WARM_STEEL, 2.2, 0.6);
  m.steel.fan(px, y + 0.1, pz, 0, 1, 0, 12, 5.5, 0.8, 0.022, 0.55);
  cracks(m, px, pz, 4, 0.9, 0.06, 4);
}

/** A blow taken: it runs down into the steel, more of it the more is held. */
export function oathHeld(m: Matter, hilt: THREE.Vector3, yaw: number, filled: number): void {
  drawnIn(m, hilt.x, hilt.y - 0.1, hilt.z, Math.round(9 + filled * 12), 1.7, 0.034 + filled * 0.02, 0.32, WARM_STEEL, yaw, 1.5);
}

/** Given back; `filled` 0–1. */
export function oathSteel(m: Matter, x: number, y: number, z: number, yaw: number, range: number, filled: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const s = 0.8 + filled * 0.4;
  const c = Math.cos(0.62);
  const h = Math.sin(0.62);
  cutLine(m, x + ux * 1.9, y + 1.15, z + uz * 1.9, uz * c, h, -ux * c, 2.7 * s, 0.09 + filled * 0.05, 0.32, filled > 0.15 ? WARM_STEEL : WHITE, 2.4);
  m.steel.fan(x + ux * 2.2, y + 0.4, z + uz * 2.2, -uz + ux * 0.7, 0.45, ux + uz * 0.7, Math.round(18 + filled * 60), 10 + filled * 5, 0.42, 0.028, 1);
  sweptScar(m, x, z, yaw, range * 0.72, 0.85, 0.14 + filled * 0.1, 6, 0.08, -1);
  if (filled > 0.5) cracks(m, x + ux * 2.3, z + uz * 2.3, 7, 2.3 + filled * 0.8, 0.11);
}

/* ---- Sunder -------------------------------------------------------------------------------------------- */

/** The split passes: sparks off the stone, and the blade's own line where it went in. */
export function sunderSteel(m: Matter, x: number, y: number, z: number, yaw: number, first: boolean): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  if (first) {
    needle(m, x - ux * 1.2, y + 4.4, z - uz * 1.2, x - ux * 0.2, y + 0.1, z - uz * 0.2, 0.11, 0.32, WHITE, 2.4, 0, 0.05);
    m.steel.fan(x, y + 0.2, z, ux * 0.6, 0.8, uz * 0.6, 40, 13, 0.5, 0.028, 1);
  } else m.steel.fan(x, y + 0.2, z, ux * 0.5, 1, uz * 0.5, 11, 11, 0.55, 0.028, 0.9);
}

/* ---- Stonebreaker ----------------------------------------------------------------------------------------- */

/** The flat of the swing. */
export function breakerSteel(m: Matter, x: number, y: number, z: number, yaw: number, range: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  cutLine(m, x + ux * 1.7, y + 1.1, z + uz * 1.7, uz, 0.06, -ux, 2.7, 0.08, 0.28, WHITE, 2.2);
  sweptScar(m, x, z, yaw, range * 0.75, 0.75, 0.16, 6, 0.08);
}

/** On stone: it answers in fire. */
export function breakerBite(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const px = x - ux * 0.8;
  const pz = z - uz * 0.8;
  m.steel.flare(px, y + 1.1, pz, yaw, 0.1, 2.4, 0.1, 0.24, WARM_STEEL, 2.4, 0.55);
  m.steel.fan(px, y + 1.1, pz, -ux * 0.7, 0.55, -uz * 0.7, 36, 11, 0.8, 0.028, 1);
  m.steel.fan(px + ux * 1.6, y + 1.1, pz + uz * 1.6, ux, 0.25, uz, 40, 19, 0.3, 0.028, 1);
}

/* ---- Hundredfold Step ---------------------------------------------------------------------------------------- */

export const STEP_STEEL = 0xb9c9d6;

/** One blink: a hairline from where the hero was to where they are, and the ground cut where they turned. */
export function stepLine(m: Matter, a: THREE.Vector3, b: THREE.Vector3): void {
  needle(m, a.x, a.y + 1.1, a.z, b.x, b.y + 1.1, b.z, 0.06, 0.6, WHITE, 2.2, 0, 0.04);
  needle(m, a.x, a.y + 0.75, a.z, b.x, b.y + 0.8, b.z, 0.026, 0.65, COLD, 1.5, 0.03, 0.15);
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / l;
  const uz = (b.z - a.z) / l;
  scar(m, b.x - ux * 1.6, b.z - uz * 1.6, b.x + ux * 0.25, b.z + uz * 0.25, 0.14, 5, 0.05);
}

/** The guard clicks home: that is the moment they are cut. */
export function sheatheStar(m: Matter, hilt: THREE.Vector3, yaw: number): void {
  m.steel.flare(hilt.x, hilt.y, hilt.z, yaw, 0.3, 1.25, 0.05, 0.4, WHITE, 2.5, 0.45);
}

/** The cut that was already there opens, from a to b. */
export function stepCut(m: Matter, a: THREE.Vector3, b: THREE.Vector3): void {
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  const z = (a.z + b.z) / 2;
  const l = a.distanceTo(b) || 1;
  const dx = (b.x - a.x) / l;
  const dy = (b.y - a.y) / l;
  const dz = (b.z - a.z) / l;
  cutLine(m, x, y, z, dx, dy, dz, l * 0.95, 0.085, 0.42, WHITE, 2.6);
  m.steel.fan(x, y, z, dx, 0.35, dz, 20, 11, 0.4, 0.026, 0.95);
  m.steel.fan(x, y, z, -dx, 0.6, -dz, 14, 9, 0.4, 0.026, 0.95);
}
