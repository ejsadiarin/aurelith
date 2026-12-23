/**
 * The Stone set's numbers and rules (#101): Upheaval and Boulder (magic),
 * Faultline (greataxe) and Stonebreaker (longsword). Pure and clock-free, like
 * `blades.ts`. Damage is in units of spell power; strength in clash power.
 */
import type { SegmentSpec } from './elements/CoverField';

export const STONE = {
  upheaval: {
    /** The ground bulges this long before the pillar comes: time to step off it (s). */
    tell: 0.42,
    /** Who is struck, and how wide the pillar is (m). */
    radius: 1.7,
    half: 1.15,
    height: 3.1,
    hp: 8,
    life: 12,
    damage: 2.55,
    /** Upward speed it gives what stood there (m/s). */
    launch: 9.5,
    /** Under a standing wall: every block this near comes up by `lift`, up to `tallest`, whole again. */
    wall: 3.4,
    lift: 1.5,
    tallest: 5.6,
    /** The hero rides it when the feet are this near its middle (m). */
    ride: 1.1,
  },
  boulder: {
    /** Out of the ground and over the hand (s). */
    windup: 0.55,
    speed: 24,
    least: 0.4,
    radius: 0.62,
    blast: 2.6,
    damage: 2.75,
    /** Torn out of raised stone within `reach`: bigger, heavier, and it hits harder. */
    reach: 3.6,
    big: 1.4,
    bigDamage: 1.25,
    bigPower: 0.5,
    /** That wall lets it by until it is this far from the hero (m). */
    clear: 4.6,
    /** It catches fire, or takes up water, this near the ground (m). */
    dip: 3.4,
  },
  faultline: {
    windup: 0.62,
    length: 10,
    halfWidth: 1.25,
    /** The ridge starts clear of the feet (m). */
    from: 2.1,
    speed: 30,
    blocks: 7,
    hp: 4,
    life: 8,
    damage: 3.6,
    aside: 1.1,
    launch: 6,
  },
  stonebreaker: {
    windup: 0.36,
    /** The blow itself: a cone in front. */
    range: 3.3,
    halfAngle: 0.7,
    damage: 2.95,
    /** Standing stone or ice within `reach` bursts, and its pieces fly on. */
    reach: 3.8,
    shards: 11,
    halfWidth: 1.9,
    speed: 26,
    base: 1.5,
    perBlock: 0.55,
    most: 3.7,
  },
} as const;

/** What a Boulder is, torn from open ground or out of a raised wall. */
export function boulderOf(fromWall: boolean): { size: number; damage: number; charge: number } {
  const b = STONE.boulder;
  return fromWall ? { size: b.radius * b.big, damage: b.damage * b.bigDamage, charge: b.bigPower } : { size: b.radius, damage: b.damage, charge: 0 };
}

/** Seconds a Boulder is in the air over `length` metres. */
export function boulderSeconds(length: number): number {
  return Math.max(STONE.boulder.least, length / STONE.boulder.speed);
}

/** What the pieces of `blocks` broken blocks do to whoever they reach. */
export function shardDamage(blocks: number): number {
  const s = STONE.stonebreaker;
  return blocks <= 0 ? 0 : Math.min(s.most, s.base + s.perBlock * blocks);
}

/** Upheaval's pillar, turned to face the caster. */
export function pillarSpec(x: number, z: number, yaw: number): SegmentSpec {
  const u = STONE.upheaval;
  return { x, z, yaw, halfWidth: u.half, halfThick: u.half * 0.92, height: u.height, order: 0 };
}

/**
 * Faultline's ridge: blocks one behind the other away from the hero, low at the
 * feet and rising toward the far end. `reach` is how far the split got. A block
 * comes up as the split passes it (`order` in ripples).
 */
export function ridgeSpecs(x: number, z: number, yaw: number, reach: number, ripple: number): SegmentSpec[] {
  const f = STONE.faultline;
  const room = Math.min(reach, f.length) - f.from;
  if (room < 0.8) return [];
  const step = (f.length - f.from) / f.blocks;
  const n = Math.max(1, Math.min(f.blocks, Math.round(room / step)));
  const long = room / n;
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const out: SegmentSpec[] = [];
  for (let i = 0; i < n; i++) {
    const d = f.from + long * (i + 0.5);
    const u = (d - f.from) / (f.length - f.from);
    // Teeth: every other one stands off the line and reaches a little higher.
    const off = (i % 2 ? 1 : -1) * 0.16;
    out.push({
      x: x + ux * d + uz * off,
      z: z + uz * d - ux * off,
      // The block's long side lies along the split.
      yaw: yaw + Math.PI / 2 + (i % 2 ? 0.16 : -0.12),
      halfWidth: (long / 2) * 1.12,
      halfThick: 0.42 + 0.2 * u,
      height: (1.15 + 1.35 * Math.sin(Math.min(1, 0.2 + u * 0.75) * Math.PI * 0.62)) * (i % 2 ? 1.12 : 0.94),
      order: (d - f.from) / f.speed / ripple,
    });
  }
  return out;
}
