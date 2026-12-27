/**
 * The shield's own skills (#221) beside Shield Rush (`blades.ts`), Parry and Tower
 * Guard (`guards.ts`): numbers and rules, pure. Damage in units of spell power, metres and seconds.
 */
export type ShieldSkillId = 'sunwheel' | 'toll';

export const SHIELD = {
  /** Thrown flat, out and home again, through everyone on the way. The arm is bare until it is back. */
  sunwheel: { tell: 0.24, out: 0.38, back: 0.42, least: 5, range: 14, bow: 0.8, halfWidth: 1.05, damage: 1.2, /** Shots this near to it are knocked out of the air (m). */ knocks: 1.2, stagger: 0.4 },
  /** Its rim driven into the ground: whoever stands in the ring is stunned. */
  toll: { tell: 0.46, radius: 4.8, damage: 1.9, stun: 1.1, push: 0.5 },
} as const;

/** Skills the bare arm cannot do while the shield is on its way. */
const NEEDS_IT: ReadonlySet<string> = new Set(['sunwheel', 'toll', 'shieldrush', 'parry', 'tower']);
export const needsShield = (id: string): boolean => NEEDS_IT.has(id);
