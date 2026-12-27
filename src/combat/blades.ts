/**
 * The blade skills' numbers and rules (#83, docs/COMBAT_DESIGN.md §2). Pure and
 * clock-free: callers pass the time, nothing here is random, so a server or a
 * Rival (#82) can run the same rules. Damage is in units of spell power.
 */
import type { BowSkillId } from './bow';
import type { FamilySkillId } from './families';
import type { ShieldSkillId } from './shield';
import { LAST_STEP } from './lastStep';
import { isPerfectGuard } from './pace';

export type BladeSkillId = 'flashcut' | 'stillwater' | 'petal' | 'reed' | 'shieldrush' | 'oath' | 'sunder' | 'rally' | 'faultline' | 'stonebreaker' | 'ebb' | FamilySkillId | BowSkillId | ShieldSkillId;

export const BLADES = {
  flashcut: {
    /** Hand to the hilt (s), then the dash (m, s). */
    tell: 0.25,
    length: 12,
    dash: 0.12,
    halfWidth: 1.1,
    /** After the last step the cuts open (s). */
    opens: 0.08,
    /** Nothing cut: this long without defence (s). */
    missOpen: 0.4,
    damage: 2.9,
  },
  /** The answer finds its target broken (`BROKEN_DAMAGE`), so it does more than this says. */
  stillwater: { window: 0.9, reach: 12, halfWidth: 2.2, step: 2.6, damage: 1.6, /** #222: how far round the hero the water lies (m): shots are cut out of the air in it, and whoever dashes in, faster than `rushing` (m/s), is met. */ zone: 5, rushing: 13, /** How far the answer throws them back. */ push: 5 },
  petal: { crouch: 0.16, air: 0.5, height: 2.5, range: 9, radius: 2.4, /** How near the aim a target is picked. */ pick: LAST_STEP.beside, past: 1.5, damage: 2.5 },
  reed: {
    windup: 0.12,
    every: 0.115,
    max: 1.6,
    /** A tap still gives this many cuts. */
    least: 3,
    range: 4.4,
    halfAngle: 0.62,
    damage: 0.16,
    lastDamage: 0.8,
    push: 2.4,
    /** Of the run: a walking pace (1.7 m/s). */
    speed: 0.2,
  },
  shieldrush: { brace: 0.16, length: 7, dash: 0.44, halfWidth: 1, damage: 2.4, slamDamage: 1, slamStagger: 1.6, /** Lighter than this and it is carried. */ carry: 0.3 },
  oath: { window: 0.8, range: 4.8, halfAngle: 0.95, base: 1, most: 3.7, /** Share of the hero's health that fills it. */ full: 0.24 },
  sunder: { windup: 0.42, length: 15, halfWidth: 2.3, speed: 40, damage: 3.7 },
  /** #222: Ebbstep: straight back, untouchable; the next skill begun within `flow` s hits harder. */
  ebb: { tell: 0.03, length: 5, dash: 0.2, untouched: 0.26, flow: 1.2, harder: 1.2 },
  rally: { seconds: 8, perBlow: 0.02, cap: 0.12 },
} as const;

/** A skill pressed this long before the hero is free still comes out (s). */
export const SKILL_BUFFER = 0.3;

/** A blow taken this soon after the guard went up makes the answer heavier. */
export const PERFECT_ANSWER = 1.25;

/** A guard held for a moment that remembers what it took: Stillwater, Oath's Answer. */
export class HeldGuard {
  private raisedAt = -Infinity;
  private open = false;
  /** Damage kept from the hero so far. */
  held = 0;
  /** The first blow came within the perfect-guard window. */
  perfect = false;
  blows = 0;

  constructor(private readonly window: number) {}

  raise(now: number): void {
    this.raisedAt = now;
    this.open = true;
    this.held = 0;
    this.blows = 0;
    this.perfect = false;
  }

  /** Does it stop a blow landing now? */
  up(now: number): boolean {
    return this.open && now >= this.raisedAt && now - this.raisedAt <= this.window + 1e-6;
  }

  /** A blow lands now: true when the guard took it. */
  take(amount: number, now: number): boolean {
    if (!this.up(now)) return false;
    if (this.blows === 0) this.perfect = isPerfectGuard(this.raisedAt, now);
    this.blows++;
    this.held += Math.max(0, amount);
    return true;
  }

  lower(): void {
    this.open = false;
  }
}

/** Stillwater's one cut. */
export function stillwaterDamage(perfect: boolean): number {
  return BLADES.stillwater.damage * (perfect ? PERFECT_ANSWER : 1);
}

/** Oath's Answer: what was held back, as a share of the hero's health, on top of a plain blow; never above `most`. */
export function oathDamage(held: number, maxHp: number, perfect: boolean): number {
  const { base, most, full } = BLADES.oath;
  const filled = Math.min(1, Math.max(0, held) / Math.max(1, maxHp * full));
  return Math.min(most, (base + (most - base) * filled) * (perfect ? PERFECT_ANSWER : 1));
}

/** Reed Storm: how many cuts are due, and when the last one falls. */
export class ReedFlurry {
  t = 0;
  cuts = 0;
  ended = false;

  start(): void {
    this.t = 0;
    this.cuts = 0;
    this.ended = false;
  }

  /** Cuts falling in this step. `ended` turns true when the last, pushing one is due. */
  step(dt: number, held: boolean): number {
    if (this.ended) return 0;
    const { windup, every, max, least } = BLADES.reed;
    this.t += dt;
    const until = Math.min(this.t, held ? max : windup + every * (least - 1));
    const due = Math.floor((until - windup) / every + 1e-6) + 1;
    const n = Math.max(0, due - this.cuts);
    this.cuts += n;
    if (this.t >= max || (!held && this.cuts >= least)) this.ended = true;
    return n;
  }
}

/** The most cuts one Reed Storm holds, before the last. */
export const REED_CUTS = Math.floor((BLADES.reed.max - BLADES.reed.windup) / BLADES.reed.every + 1e-6) + 1;

/** The tilt of cut `i` in the air: always across the one before, never the same twice in a row. */
export function reedRoll(i: number): number {
  return (i % 2 ? 1 : -1) * (0.25 + ((i * 0.618034) % 1) * 0.95);
}

interface Spot {
  x: number;
  z: number;
}

/**
 * Falling Petal: lands `past` metres behind the target as seen from the hero;
 * with nobody there, on the aimed point.
 */
export function petalLanding(hero: Spot, aim: Spot, target: (Spot & { radius: number }) | null, out: Spot, behind: number = BLADES.petal.past): Spot {
  if (!target) {
    out.x = aim.x;
    out.z = aim.z;
    return out;
  }
  let dx = target.x - hero.x;
  let dz = target.z - hero.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3) {
    dx = aim.x - hero.x;
    dz = aim.z - hero.z;
  }
  const inv = 1 / (Math.hypot(dx, dz) || 1);
  const past = target.radius + behind;
  out.x = target.x + dx * inv * past;
  out.z = target.z + dz * inv * past;
  return out;
}

/** Does something coming from (x, z) meet the front of a hero facing `yaw`? */
export function fromFront(heroX: number, heroZ: number, yaw: number, x: number, z: number): boolean {
  const dx = x - heroX;
  const dz = z - heroZ;
  const d = Math.hypot(dx, dz);
  return d < 1e-3 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d > 0.17;
}
