import { describe, expect, it } from 'vitest';
import { HANDS, stoneLets, stonePull } from '../src/combat/hands';

const R = HANDS.lodestone.radius;

describe('the hanging Lodestone', () => {
  it('pulls softly at first, then harder, and harder still near its heart', () => {
    expect(stonePull(4, 0)).toBe(0);
    expect(stonePull(4, 0.4)).toBeLessThan(1);
    for (let t = 0.2; t < HANDS.lodestone.ramp; t += 0.2) expect(stonePull(4, t + 0.2)).toBeGreaterThan(stonePull(4, t));
    expect(stonePull(1, 2)).toBeGreaterThan(stonePull(6, 2));
    expect(stonePull(R, 2)).toBe(0);
    // It is still growing halfway through its time.
    expect(HANDS.lodestone.ramp).toBeGreaterThan(HANDS.lodestone.seconds * 0.5);
  });

  it('a dash skill gets out, the evade everybody has does not', () => {
    expect(stoneLets('skill', 0, 0, 5, 0, 13, 0)).toBe(1);
    expect(stoneLets('evade', 0, 0, 5, 0, 8.4, 0)).toBe(0);
    // Aslant: it ends no farther out than it began.
    const u = stoneLets('evade', 0, 0, 5, 0, 4, 3.4);
    expect(Math.hypot(5 - u, 3.4 * u)).toBeLessThanOrEqual(5 + 1e-9);
    // Inward, and from outside its reach, it goes as ever.
    expect(stoneLets('evade', 0, 0, 5, 0, 2, 0)).toBe(1);
    expect(stoneLets('evade', 0, 0, R + 0.1, 0, R + 3, 0)).toBe(1);
  });
});
