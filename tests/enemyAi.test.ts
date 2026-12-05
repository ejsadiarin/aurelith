import { describe, expect, it } from 'vitest';
import { assignTokens, circlePoint, separation } from '../src/game/ai/tokens';

describe('melee tokens (#14)', () => {
  it('gives at most two tokens, to the nearest contenders', () => {
    const c = [
      { id: 1, distance: 6 },
      { id: 2, distance: 2 },
      { id: 3, distance: 4 },
      { id: 4, distance: 9 },
    ];
    expect([...assignTokens(c, new Set(), 2)].sort()).toEqual([2, 3]);
  });

  it('holders keep their token while within reach, even if others are nearer', () => {
    const c = [
      { id: 1, distance: 7 },
      { id: 2, distance: 1 },
      { id: 3, distance: 1.5 },
    ];
    expect([...assignTokens(c, new Set([1, 3]), 2)].sort()).toEqual([1, 3]);
  });

  it('a staggered or far holder loses its token to the next contender', () => {
    const c = [
      { id: 1, distance: 3, blocked: true },
      { id: 2, distance: 12 },
      { id: 3, distance: 5 },
      { id: 4, distance: 6 },
    ];
    expect([...assignTokens(c, new Set([1, 2]), 2)].sort()).toEqual([3, 4]);
  });
});

describe('separation steering (#14)', () => {
  it('pushes away from an overlapping neighbour, none when apart', () => {
    const self = { x: 0, z: 0, radius: 0.5 };
    const out = { x: 0, z: 0 };
    separation(self, [self, { x: 0.6, z: 0, radius: 0.5 }], 1.5, out);
    expect(out.x).toBeLessThan(0);
    expect(Math.abs(out.z)).toBeLessThan(1e-9);
    separation(self, [{ x: 5, z: 0, radius: 0.5 }], 1.5, out);
    expect(out.x).toBe(0);
  });

  it('circling keeps the ring distance and moves around the hero', () => {
    const p = circlePoint(0, 0, 0, 5, 5, 1, 0.3);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(5, 6);
    expect(p.x).toBeGreaterThan(0);
  });
});
