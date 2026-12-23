import { describe, expect, it } from 'vitest';
import { chainOrder } from '../src/combat/chainOrder';

const body = (x: number, z: number, charged = false) => ({ x, z, charged });
const HERO = { x: 0, z: 0 };

describe('the order Silence passes through (#127)', () => {
  const bodies = [body(0, 2), body(0, 9), body(0, 7), body(0, 12, true)];

  it('goes to the nearest, the charged ones first, without a lock', () => {
    expect(chainOrder(bodies, HERO, 6, 13)).toEqual([3, 1, 2, 0]);
  });

  it('starts at the locked enemy and goes on from there', () => {
    expect(chainOrder(bodies, HERO, 6, 13, 2)).toEqual([2, 3, 1, 0]);
    const plain = bodies.slice(0, 3);
    expect(chainOrder(plain, HERO, 6, 13, 1)).toEqual([1, 2, 0]);
  });

  it('keeps to its number of steps, and ignores a lock out of reach', () => {
    expect(chainOrder(bodies, HERO, 2, 13, 0)).toEqual([0, 3]);
    expect(chainOrder(bodies.slice(0, 3), HERO, 6, 13, -1)).toEqual([0, 2, 1]);
  });
});
