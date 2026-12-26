/**
 * The Frost set's numbers and rules (#101): Ice Spears, Frostbreak and Glacier. Pure and
 * clock-free, like `waters.ts`. Damage is in units of spell power.
 */
import type { SegmentSpec } from './elements/CoverField';

export const FROST = {
  icespears: {
    count: 5,
    /** They form in the air during the cast, one after another, and are thrown the same way (s). */
    windup: 0.5,
    form: 0.07,
    gap: 0.11,
    speed: 36,
    /** They fly on this far past where they were aimed, looking for something to stick in (m). */
    past: 4,
    radius: 0.28,
    damage: 0.5,
    /** Group on the target (m), and how long they stay stuck (s). */
    spread: 0.32,
    stand: 2.6,
  },
  frostbreak: {
    /** Ice breaks out of the ground this far (m), this fast (m/s), this wide to each side. */
    length: 14,
    speed: 40,
    halfWidth: 2,
    damage: 1.4,
    /** It stands this long (s); the second cast bursts all of it, running along it from end to end. */
    stand: 4.4,
    burst: 2.2,
    burstSpeed: 90,
    /** Metres between two rows of it. */
    row: 1.1,
  },
  glacier: {
    /** Bastion's own arc (`COVER.stone`): as wide, as bowed. */
    width: 12.6,
    bow: 1.8,
    /** As tall as the Bastion (`COVER.stone.height`). */
    height: 3.5,
    thick: 1.5,
    segments: 9,
    hp: 5,
    life: 14,
    /** Whoever stood there is thrown off it. */
    damage: 0.8,
    /** The ground is glazed this far out on both sides (m), again this often (s). */
    glaze: 1.5,
    every: 1.5,
    /** The hero on it, or on the glaze beside it: faster, and slow to stop. */
    speed: 1.4,
    slide: 0.16,
    /** Fire on the ground beside it eats this much of a block each 0.2 s (clash power). */
    thaw: 0.4,
    /** Burst by stone: the pieces fly on this far (m). */
    shards: 8,
    halfWidth: 1.7,
    base: 1,
    perBlock: 0.4,
    most: 2.4,
  },
} as const;

/** What the pieces of `blocks` burst blocks of ice do to whoever they reach. */
export function iceShardDamage(blocks: number): number {
  const g = FROST.glacier;
  return blocks <= 0 ? 0 : Math.min(g.most, g.base + g.perBlock * blocks);
}

/** Where spear `i` hangs while it forms: a fan over the shoulders. `right`, `up` and `back` of the hero (m). */
export function spearSeat(i: number, out: { right: number; up: number; back: number }): void {
  const u = i - (FROST.icespears.count - 1) / 2;
  out.right = u * 0.62;
  out.up = 2.55 - Math.abs(u) * 0.3;
  out.back = 0.35 + Math.abs(u) * 0.12;
}

/** The wall: blocks side by side across (dirX, dirZ), level on top so it can be slid along. */
export function glacierSpecs(x: number, z: number, dirX: number, dirZ: number, width: number = FROST.glacier.width): SegmentSpec[] {
  const g = FROST.glacier;
  const l = Math.hypot(dirX, dirZ) || 1;
  const fx = dirX / l;
  const fz = dirZ / l;
  const n = Math.max(3, Math.min(9, Math.round(width / (g.width / g.segments))));
  const half = width / n / 2;
  const bow = (g.bow * width) / g.width;
  const out: SegmentSpec[] = [];
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n) * 2 - 1;
    const slope = (2 * bow * u) / (width / 2);
    out.push({
      x: x + fz * u * (width / 2) - fx * bow * u * u,
      z: z - fx * u * (width / 2) - fz * bow * u * u,
      yaw: Math.atan2(fx + fz * slope, fz - fx * slope),
      halfWidth: half * Math.hypot(1, slope) * 1.05,
      halfThick: g.thick / 2,
      height: g.height,
      // It grows from one end to the other.
      order: i * 1.6,
    });
  }
  return out;
}
