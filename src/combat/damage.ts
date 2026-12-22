import { rand } from '../core/rng';

export interface DamageRoll {
  damage: number;
  crit: boolean;
}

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
  let damage = base * (1 - spread / 2 + random() * spread);
  if (crit) damage *= critMultiplier;
  return { damage, crit };
}
