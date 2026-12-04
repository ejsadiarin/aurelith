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
): DamageRoll {
  const crit = random() < critChance;
  let damage = base * (0.9 + random() * 0.2);
  if (crit) damage *= critMultiplier;
  return { damage, crit };
}
