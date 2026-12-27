/**
 * The defences of #104, numbers and rules (docs/COMBAT_DESIGN.md → New
 * defences): Halo Lattice and Cloister (hexagon barriers), Rainveil, Rimeguard
 * and Galewheel. Pure and clock-free, like `guards.ts`. Strength is the clash
 * power of `elements/table.ts`; damage is in spell power.
 */
import type { ElementId } from './elements/types';
import type { HexSeat } from './hexCells';

export type WardSkillId = 'lattice' | 'cloister' | 'veil' | 'rime' | 'galewheel';
export const WARD_SKILLS: readonly WardSkillId[] = ['lattice', 'cloister', 'veil', 'rime', 'galewheel'];

export const WARDS = {
  lattice: {
    cost: 26,
    cooldown: 13,
    width: 6.4,
    height: 2.9,
    spacing: 0.72,
    bend: 9,
    /** It stands this long (s), and each cell this much. */
    life: 7,
    cell: 3.2,
  },
  cloister: {
    cost: 32,
    cooldown: 18,
    /** A whole sphere round the hero, its middle this high above the feet: it can be seen round them in the air, too. */
    radius: 3.2,
    lift: 1,
    life: 7,
    cell: 2.8,
    /** Its star in the Constellation makes every cell this much stronger. */
    kindled: 1.25,
    /** Bodies are held out at this distance (m); whoever stands in it as it opens is pushed there. */
    hold: 3.45,
    /** The part of its cells it needs to hold together: those under the ground are never struck. */
    least: 0.55,
    /** #214: a blade that dashes into it loses half its force, and tears this share of its cells out where it struck. */
    tears: { flashcut: 0.16, thunderstep: 0.16, petal: 0.16, skyclap: 0.2, shieldrush: 0.16, heron: 0.16, wake: 0.16, swallow: 0.06 } as Readonly<Record<string, number>>,
    /** Share of that blow that comes through its own hole. */
    follows: 0.5,
  },
  /** Both barriers. */
  barrier: {
    /** Stone breaks a cell this much harder and jars its neighbours; anything else hardly does. */
    stone: 1.5,
    void: 1.25,
    jar: 0.6,
    splash: 0.2,
    /** Below this share of its cells the rest goes out too. */
    least: 0.3,
    /** What gets through the cell it broke; less than this is nothing. */
    through: 0.35,
    /** Storm left in the cells: how long, and what touching it does. */
    charge: 4,
    shock: 0.7,
    shockEvery: 0.8,
  },
  veil: {
    cost: 22,
    cooldown: 12,
    width: 6.6,
    height: 2.7,
    bend: 5.5,
    life: 6,
    /** A shot that went through flies at this share of its speed with this share of its power. */
    pace: 0.4,
    power: 0.5,
    /** Whoever wades through keeps this share of their step, and is soaked this often (s). */
    wade: 0.35,
    every: 0.6,
    /** Frozen: a wall of ice, this strong, for this long (s). */
    ice: { hp: 4, life: 8, blocks: 8 },
  },
  rime: {
    cost: 14,
    cooldown: 9,
    /** Up this long (s); a blow in the first moment freezes whoever struck. */
    hold: 1.6,
    perfect: 0.2,
    /** Share of a blow that still comes through, and what the cold does back. */
    leak: 0.25,
    damage: 0.6,
    speed: 0.5,
    ground: 2.4,
  },
  galewheel: {
    cost: 18,
    cooldown: 12,
    life: 3.5,
    radius: 2.3,
    /** Shots stronger than this are too heavy to turn. */
    heaviest: 3,
    /** What it does to whoever stands in it, and how often (s). */
    damage: 0.22,
    every: 0.6,
    push: 0.5,
    sweep: 0.2,
  },
} as const;

export function isWardSkill(id: string): id is WardSkillId {
  return (WARD_SKILLS as readonly string[]).includes(id);
}

/* ---- where something crosses ---------------------------------------------------- */

export interface Crossing {
  /** Fraction of the way (0–1), and the point in the barrier's own frame. */
  t: number;
  x: number;
  y: number;
  z: number;
}

/** A wall bent back at its ends (`hexCells.bent`): how far ahead its face is at `x`. */
export function wallFace(x: number, bend: number): number {
  const a = Math.max(-1, Math.min(1, x / bend));
  return -bend * (1 - Math.sqrt(1 - a * a));
}

/** The way from a to b through a bent wall of `width` × `height`, in the wall's frame. Null: past it. */
export function crossWall(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, height: number, bend: number, out: Crossing): Crossing | null {
  const fa = az - wallFace(ax, bend);
  const fb = bz - wallFace(bx, bend);
  if (fa === fb || fa > 0 === fb > 0) return null;
  const t = fa / (fa - fb);
  out.t = t;
  out.x = ax + (bx - ax) * t;
  out.y = ay + (by - ay) * t;
  out.z = az + (bz - az) * t;
  return Math.abs(out.x) <= width / 2 + 0.2 && out.y >= -0.3 && out.y <= height + 0.2 ? out : null;
}

/** The way from outside a dome of `radius` about the origin to the inside. Null: it stays out, or began within. */
export function crossDome(ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number, out: Crossing): Crossing | null {
  const c = ax * ax + ay * ay + az * az - radius * radius;
  if (c <= 0) return null;
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-9) return null;
  const b = ax * dx + ay * dy + az * dz;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > 1) return null;
  out.t = t;
  out.x = ax + dx * t;
  out.y = ay + dy * t;
  out.z = az + dz * t;
  return out;
}

/* ---- the cells -------------------------------------------------------------------- */

/** The strength of a barrier, cell by cell. */
export class HexBarrier {
  readonly hp: Float32Array;
  /** Cells that went out in the last `hit`. */
  readonly broken: number[] = [];
  /** Storm left in it (s). */
  charged = 0;
  private left: number;

  constructor(
    readonly seats: readonly HexSeat[],
    readonly full: number,
    private readonly least: number = WARDS.barrier.least,
  ) {
    this.hp = new Float32Array(seats.length).fill(full);
    this.left = seats.length;
  }

  get standing(): number {
    return this.left;
  }

  /** Too few cells to hold together. */
  get spent(): boolean {
    return this.left < this.seats.length * this.least;
  }

  /** The standing cell at a point of the barrier, or −1 for a hole (or past the rim). */
  at(x: number, y: number, z: number): number {
    let best = Infinity;
    let cell = -1;
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i];
      const d = (s.x - x) ** 2 + (s.y - y) ** 2 + (s.z - z) ** 2;
      if (d < best) (best = d), (cell = i);
    }
    if (cell < 0 || this.hp[cell] <= 0) return -1;
    return best <= (this.seats[cell].size * 1.7) ** 2 ? cell : -1;
  }

  /**
   * One attack meets one cell. Returns the share of it that goes on: 0 while
   * the cell holds, and when it only just broke it.
   */
  hit(cell: number, power: number, element: ElementId): number {
    this.broken.length = 0;
    if (cell < 0 || this.hp[cell] <= 0 || power <= 0) return 1;
    const rule = WARDS.barrier;
    const force = power * (element === 'stone' ? rule.stone : element === 'void' ? rule.void : 1);
    const need = this.hp[cell];
    this.take(cell, force);
    const jar = force * (element === 'stone' ? rule.jar : rule.splash);
    for (const i of this.seats[cell].near) this.take(i, jar);
    const left = (force - need) / force;
    // The last of a worn cell still takes all of a blow a whole one would have held.
    return force <= this.full || left < rule.through ? 0 : left;
  }

  /** Torn open at a point: the nearest cells that still stand go out, `share` of the whole. */
  tear(x: number, y: number, z: number, share: number): void {
    this.broken.length = 0;
    const far = (i: number): number => (this.seats[i].x - x) ** 2 + (this.seats[i].y - y) ** 2 + (this.seats[i].z - z) ** 2;
    const near = this.seats.map((_, i) => i).filter((i) => this.hp[i] > 0).sort((a, b) => far(a) - far(b));
    for (const i of near.slice(0, Math.ceil(this.seats.length * share))) this.take(i, this.hp[i]);
  }

  private take(cell: number, force: number): void {
    if (this.hp[cell] <= 0) return;
    this.hp[cell] = Math.max(0, this.hp[cell] - force);
    if (this.hp[cell] > 1e-3) return;
    this.hp[cell] = 0;
    this.left--;
    this.broken.push(cell);
  }
}

/* ---- the others ---------------------------------------------------------------------- */

export type RimeAnswer =
  /** A shot, or no one near to chill: the blow lands whole. */
  | { kind: 'through' }
  /** Fire: the ice is gone and the blow lands whole. */
  | { kind: 'melt' }
  /** `leak` of it lands and the attacker is chilled, or frozen when met as it went up. */
  | { kind: 'chill' | 'freeze'; leak: number };

export function rimeAnswer(since: number, melee: boolean, element: ElementId | null): RimeAnswer {
  if (element === 'solar') return { kind: 'melt' };
  if (!melee) return { kind: 'through' };
  return since <= WARDS.rime.perfect + 1e-6 ? { kind: 'freeze', leak: 0 } : { kind: 'chill', leak: WARDS.rime.leak };
}

/** Which way a shot flying (dx, dz) goes on from a point (ox, oz) of the wheel around the middle. Unit length. */
export function turnedAway(ox: number, oz: number, dx: number, dz: number): { x: number; z: number } {
  // Round with the wheel, and outward.
  const l = Math.hypot(ox, oz) || 1;
  const side = ox * dz - oz * dx >= 0 ? 1 : -1;
  const x = ox / l - (oz / l) * side * 1.4;
  const z = oz / l + (ox / l) * side * 1.4;
  const n = Math.hypot(x, z);
  return { x: x / n, z: z / n };
}

/** What the elements make of a standing veil. */
export function veilMeets(element: ElementId): 'steam' | 'freeze' | 'conduct' | null {
  return element === 'solar' ? 'steam' : element === 'frost' ? 'freeze' : element === 'storm' ? 'conduct' : null;
}
