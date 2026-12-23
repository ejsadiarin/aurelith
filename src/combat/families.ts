/**
 * The other blades' skills (#83) and the elemental blade skills (#101): numbers
 * and rules, pure and clock-free like `blades.ts`. An elemental blade skill asks
 * for its weapon, never for an attunement. Damage is in units of spell power,
 * strength against skills and cover in clash power (`elements/table.ts`).
 */

export type FamilySkillId = 'undertow' | 'icicle' | 'skybolt' | 'heron';

export const FAMILIES = {
  /** The spear's point: a blow landing in the last part of its reach does more. */
  tip: { from: 0.66, damage: 1.25 },
  undertow: {
    tell: 0.28,
    length: 11,
    speed: 46,
    halfWidth: 0.95,
    damage: 1.5,
    /** Dragged in over this long, up to `stop` metres before the hero, and there onto the point. */
    pull: 0.36,
    stop: 2.7,
    point: 1.05,
    /** Heavier than this (it moves less) and only the water reaches it. */
    carry: 0.3,
  },
  icicle: {
    tell: 0.3,
    reach: 5.6,
    halfWidth: 0.85,
    damage: 2.35,
    /** The spike it leaves: where, how thick and tall, how strong, how long. */
    at: 4.5,
    half: 0.62,
    height: 2.7,
    hp: 4,
    life: 10,
  },
  skybolt: {
    throw: 0.36,
    range: 24,
    speed: 48,
    damage: 1.25,
    /** Whoever is this near its line is run through. */
    halfWidth: 0.7,
    /** It stands this long before the lightning finds it: time to step away (s). */
    wait: 0.55,
    radius: 3,
    /** Through soaked ground the strike spreads. */
    wetRadius: 4.8,
    bolt: 2.2,
    /** Then it flies back to the hand (s). */
    back: 0.34,
  },
  heron: {
    plant: 0.26,
    air: 0.62,
    height: 3.1,
    range: 11,
    pick: 2.8,
    /** Comes down this far past the target: a spear's length, so the thrust back is the tip's. */
    past: 3,
    reach: 5.2,
    halfWidth: 0.95,
    damage: 2.3,
  },
} as const;

/** What the spear's point adds at `distance` (to the target's near side) of a blow that reaches `reach`. */
export function tipShare(distance: number, reach: number): number {
  return distance >= reach * FAMILIES.tip.from ? FAMILIES.tip.damage : 1;
}

/** Undertow: how far along its pull (0–1) the caught one is at `t` seconds; it starts with a jerk and settles. */
export function pullShare(t: number): number {
  const u = Math.min(1, Math.max(0, t / FAMILIES.undertow.pull));
  return 1 - (1 - u) * (1 - u);
}

/** Seconds Skybolt's spear is in the air over `length` metres. */
export function spearSeconds(length: number): number {
  return Math.max(0.08, length / FAMILIES.skybolt.speed);
}
