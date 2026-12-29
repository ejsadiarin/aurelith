import { rand } from '../core/rng';

export interface DamageRoll {
  damage: number;
  crit: boolean;
}

/** Every blow at the middle of its roll: for weighing skills against each other (`arts:check`), never in play. */
export const dice = { even: false };

/**
 * One damage roll, shared by the hero, abilities and the debug API so it can be
 * tested deterministically with a seeded RNG.
 */
export function rollDamage(
  base: number,
  critChance: number,
  critMultiplier: number,
  random: () => number = rand,
  /** Width of the roll around `base`; 0 for basic attacks (#86: every swing alike). */
  spread = 0.2,
): DamageRoll {
  const crit = random() < critChance;
  let damage = base * (1 + (random() - 0.5) * (dice.even ? 0 : spread));
  if (crit) damage *= critMultiplier;
  return { damage, crit };
}
