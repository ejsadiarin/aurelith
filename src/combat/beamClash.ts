/**
 * Beam clash (#26, #52): two sustained beams meet head-on and the meeting point
 * becomes a tug-of-war: the Solar Cannon against the Warden's eclipse beam.
 * Pure and unit-tested. Everything that only passes (bolts, orbs, waves,
 * instant beams) meets in `elements/clash.ts`; `clashRates` brings the same
 * power and elements here (#77).
 */
import { elementEdge, type ClashSide } from './elements/clash';

export const CLASH = {
  /** Both beams must point at each other within this angle (rad, ~15°). */
  headOn: (15 * Math.PI) / 180,
  /** Each attack press pushes the clash point this far toward the Warden. */
  pressPush: 0.6,
  /** The Warden pushes back this fast (m/s). */
  wardenPush: 1.2,
  /** Margin at each end where the clash resolves (m). */
  margin: 1.2,
  /** The Warden's break after a won clash (s). */
  stagger: 3,
  /** Power ratio (near side to far side) at which the numbers above hold: a full Solar Cannon against the eclipse. */
  par: 7 / 9,
} as const;

/** How hard each side pushes. */
export interface ClashRates {
  /** Metres the near side gains per press. */
  press: number;
  /** Metres per second the far side takes back. */
  push: number;
}

/**
 * Rates for two beams of any power and element: the better one presses further
 * and gives less ground. Gentle (a square root), so skill still decides.
 */
export function clashRates(near: ClashSide, far: ClashSide): ClashRates {
  const a = near.power * elementEdge(near.element, far.element);
  const b = far.power * elementEdge(far.element, near.element);
  const k = Math.sqrt(Math.min(4, Math.max(0.25, a / Math.max(1e-3, b) / CLASH.par)));
  return { press: CLASH.pressPush * k, push: CLASH.wardenPush / k };
}

const PAR: ClashRates = { press: CLASH.pressPush, push: CLASH.wardenPush };

/** Shortest angle between two yaws (radians). */
export function angleBetween(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * True when the hero's beam (yaw `heroYaw`) and the Warden's (yaw `wardenYaw`)
 * point at each other: each within `CLASH.headOn` of the line between them.
 * Yaw convention: atan2(dx, dz).
 */
export function beamsHeadOn(hx: number, hz: number, heroYaw: number, wx: number, wz: number, wardenYaw: number): boolean {
  const toWarden = Math.atan2(wx - hx, wz - hz);
  const toHero = Math.atan2(hx - wx, hz - wz);
  return angleBetween(heroYaw, toWarden) <= CLASH.headOn && angleBetween(wardenYaw, toHero) <= CLASH.headOn;
}

export type ClashResult = 'hero' | 'warden' | null;

/** The clash point as a distance from the hero along the line to the Warden. */
export class ClashState {
  /** Metres from the hero. */
  d: number;
  result: ClashResult = null;
  presses = 0;

  constructor(
    readonly length: number,
    private readonly rates: ClashRates = PAR,
  ) {
    this.d = length / 2;
  }

  /** 0 at the hero, 1 at the Warden. */
  get ratio(): number {
    return this.length > 0 ? this.d / this.length : 0.5;
  }

  press(): void {
    if (this.result) return;
    this.presses++;
    this.d = Math.min(this.length, this.d + this.rates.press);
    this.resolve();
  }

  update(dt: number): ClashResult {
    if (this.result) return this.result;
    this.d = Math.max(0, this.d - this.rates.push * dt);
    this.resolve();
    return this.result;
  }

  private resolve(): void {
    if (this.d >= this.length - CLASH.margin) this.result = 'hero';
    else if (this.d <= CLASH.margin) this.result = 'warden';
  }
}
