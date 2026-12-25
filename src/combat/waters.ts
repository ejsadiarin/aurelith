/**
 * The Tide set's numbers and rules (#101): Riptide, Water Prison, Rainfall.
 * Pure and clock-free, like `stone.ts`. Damage is in units of spell power.
 */
import type { ElementId } from './elements/types';

export const TIDE = {
  riptide: {
    /** It stands up in front of the hero this long before it runs (s). */
    rise: 0.34,
    speed: 12.5,
    length: 18,
    height: 2.7,
    /** It starts this far ahead (m). */
    from: 1.7,
    /** Its middle lies this far behind the hero: a shallow arc that widens as it runs. */
    back: 16,
    half: 0.17,
    /** Strips across it; each is stopped by what stands in its own way. */
    lanes: 9,
    /** Seconds it takes to fall apart at the end. */
    fall: 0.45,
    damage: 2.8,
    /** Borne into a wall. */
    slam: 0.8,
    /** What moves less than this under a blow isn't carried, only struck and soaked. */
    carry: 0.5,
    /** Clash power of the whole wave against what stands in its way. */
    power: 5,
  },
  prison: {
    /** The water gathers on the ground this long: time to step out (s). */
    tell: 0.5,
    radius: 1.7,
    /** How long it holds, and how high (m). */
    hold: 3.2,
    lift: 1.15,
    carry: 0.5,
    close: 0.8,
    drown: 0.16,
    every: 0.5,
    /** How it ends: by itself, by a strong blow, by lightning, or as ice. */
    burst: 0.7,
    struck: 1.1,
    storm: 2.2,
    shatter: 1.6,
    /** It hangs as ice this long before it falls (s). */
    hang: 0.4,
  },
  rainfall: {
    /** The cloud gathers (s). */
    tell: 0.1,
    /** The first drops reach the ground (s after that). */
    lands: 0.2,
    radius: 6,
    seconds: 6,
    top: 8.5,
    every: 0.5,
    damage: 0.17,
  },
} as const;

/** How a held target gets out. `null`: it stays in. */
export type PrisonEnd = 'time' | 'struck' | 'storm' | 'ice';

/** What a blow of `element` and weight does to a Water Prison. */
export function prisonAnswer(element: ElementId | null, heavy: boolean): Exclude<PrisonEnd, 'time'> | null {
  if (element === 'storm') return 'storm';
  if (element === 'frost') return 'ice';
  return heavy ? 'struck' : null;
}

/** Damage as it ends, in spell power. */
export function prisonDamage(end: PrisonEnd): number {
  const p = TIDE.prison;
  return end === 'storm' ? p.storm : end === 'ice' ? p.shatter : end === 'struck' ? p.struck : p.burst;
}

export interface TideWave {
  /** Middle of its arc: behind the hero. */
  x: number;
  z: number;
  yaw: number;
  /** How far the crest has run (m from the hero). */
  d: number;
  /** Per lane: where something stopped it, or Infinity. */
  stop: Float32Array;
}

export function tideWave(x: number, z: number, yaw: number): TideWave {
  const { back, lanes, from } = TIDE.riptide;
  return { x: x - Math.sin(yaw) * back, z: z - Math.cos(yaw) * back, yaw, d: from, stop: new Float32Array(lanes).fill(Infinity) };
}

/** Bearing of a lane's middle. */
export function laneYaw(w: TideWave, lane: number): number {
  const { half, lanes } = TIDE.riptide;
  return w.yaw + half * (((lane + 0.5) / lanes) * 2 - 1);
}

/** Where a lane is `d` metres out. */
export function lanePoint(w: TideWave, lane: number, d: number, out: { x: number; z: number }): void {
  const a = laneYaw(w, lane);
  const r = TIDE.riptide.back + d;
  out.x = w.x + Math.sin(a) * r;
  out.z = w.z + Math.cos(a) * r;
}

/** The lane (x, z) is in, or −1 beside the wave; `out.d` is how far out it is. */
export function laneAt(w: TideWave, x: number, z: number, out: { d: number }): number {
  const { half, lanes, back } = TIDE.riptide;
  const dx = x - w.x;
  const dz = z - w.z;
  out.d = Math.hypot(dx, dz) - back;
  let a = Math.atan2(dx, dz) - w.yaw;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  if (Math.abs(a) > half) return -1;
  return Math.min(lanes - 1, Math.floor(((a / half + 1) / 2) * lanes));
}

/** Is a lane still running? */
export const laneRuns = (w: TideWave, lane: number): boolean => w.stop[lane] === Infinity;

/** Lanes still running. */
export function running(w: TideWave): number {
  let n = 0;
  for (const s of w.stop) if (s === Infinity) n++;
  return n;
}
