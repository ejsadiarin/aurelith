import { describe, expect, it } from 'vitest';
import { chance, getSeed, pick, rand, randInt, randRange, setSeed } from '../src/core/rng';

describe('seeded rng', () => {
  it('produces the same sequence for the same seed', () => {
    setSeed(12345);
    const first = Array.from({ length: 12 }, () => rand());
    setSeed(12345);
    const second = Array.from({ length: 12 }, () => rand());
    expect(second).toEqual(first);
  });

  it('produces a different sequence for a different seed', () => {
    setSeed(1);
    const first = Array.from({ length: 8 }, () => rand());
    setSeed(2);
    const second = Array.from({ length: 8 }, () => rand());
    expect(second).not.toEqual(first);
  });

  it('reports the active seed', () => {
    setSeed(9876.9);
    expect(getSeed()).toBe(9876);
  });

  it('keeps rand in [0, 1)', () => {
    setSeed(7);
    for (let i = 0; i < 500; i += 1) {
      const value = rand();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('maps ranges, integers and picks deterministically', () => {
    setSeed(42);
    const ranges = Array.from({ length: 20 }, () => randRange(-3, 5));
    expect(ranges.every((value) => value >= -3 && value <= 5)).toBe(true);
    setSeed(42);
    const ints = Array.from({ length: 20 }, () => randInt(2, 4));
    expect(ints.every((value) => value >= 2 && value <= 4)).toBe(true);
    setSeed(42);
    const picks = Array.from({ length: 10 }, () => pick(['a', 'b', 'c']));
    expect(picks.every((value) => ['a', 'b', 'c'].includes(value))).toBe(true);
  });

  it('normalises chance probabilities', () => {
    setSeed(5);
    expect(chance(0)).toBe(false);
    expect(chance(1)).toBe(true);
  });
});
