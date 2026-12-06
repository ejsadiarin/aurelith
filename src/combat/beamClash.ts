/**
 * Beam clash (#26, #52): the Solar Cannon meets the Warden's eclipse beam
 * head-on and the meeting point becomes a tug-of-war. Pure and unit-tested.
 */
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
} as const;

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

  constructor(readonly length: number) {
    this.d = length / 2;
  }

  /** 0 at the hero, 1 at the Warden. */
  get ratio(): number {
    return this.length > 0 ? this.d / this.length : 0.5;
  }

  press(): void {
    if (this.result) return;
    this.presses++;
    this.d = Math.min(this.length, this.d + CLASH.pressPush);
    this.resolve();
  }

  update(dt: number): ClashResult {
    if (this.result) return this.result;
    this.d = Math.max(0, this.d - CLASH.wardenPush * dt);
    this.resolve();
    return this.result;
  }

  private resolve(): void {
    if (this.d >= this.length - CLASH.margin) this.result = 'hero';
    else if (this.d <= CLASH.margin) this.result = 'warden';
  }
}
