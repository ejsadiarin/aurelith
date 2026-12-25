import { describe, expect, it } from 'vitest';
import { chainOrder } from '../src/combat/chainOrder';

const body = (x: number, z: number, charged = false) => ({ x, z, charged });
const HERO = { x: 0, z: 0 };

describe('the order Silence passes through (#127)', () => {
  const bodies = [body(0, 2), body(0, 9), body(0, 7), body(0, 12, true)];

  it('takes a charged one first; without another charge it ends there', () => {
    expect(chainOrder(bodies, HERO, 4, 7)).toEqual([3]);
    expect(chainOrder(bodies.slice(0, 3), HERO, 4, 7)).toEqual([0]);
  });

  it('starts at the one aimed at, and leaps on only to charged ones near the last', () => {
    expect(chainOrder(bodies, HERO, 4, 7, 2)).toEqual([2, 3]);
    expect(chainOrder(bodies, HERO, 4, 7, 0)).toEqual([0]);
    const charged = [body(0, 3, true), body(0, 8, true), body(0, 14, true), body(0, 30, true)];
    expect(chainOrder(charged, HERO, 4, 7)).toEqual([0, 1, 2]);
  });

  it('keeps to its number of steps', () => {
    expect(chainOrder([1, 2, 3, 4, 5].map((z) => body(0, z, true)), HERO, 4, 7)).toEqual([0, 1, 2, 3]);
  });
});
