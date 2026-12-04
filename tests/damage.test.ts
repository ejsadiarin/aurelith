import { describe, expect, it } from 'vitest';
import { rollDamage } from '../src/combat/damage';
import { rand, setSeed } from '../src/core/rng';

describe('damage rolls', () => {
  it('is deterministic for a seeded rng', () => {
    setSeed(2026);
    const first = Array.from({ length: 10 }, () => rollDamage(100, 0.25, 2, rand));
    setSeed(2026);
    const second = Array.from({ length: 10 }, () => rollDamage(100, 0.25, 2, rand));
    expect(second).toEqual(first);
  });

  it('always crits at 100% and never at 0%', () => {
    expect(rollDamage(10, 1, 2, () => 0).crit).toBe(true);
    expect(rollDamage(10, 0, 2, () => 0.99).crit).toBe(false);
  });

  it('keeps the 0.9–1.1 variance band and applies the crit multiplier', () => {
    const normal = rollDamage(100, 0, 2, () => 0.5);
    expect(normal.damage).toBeCloseTo(100, 5);
    const crit = rollDamage(100, 1, 2, () => 0.5);
    expect(crit.damage).toBeCloseTo(200, 5);
  });
});
