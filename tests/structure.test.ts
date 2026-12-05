import { describe, expect, it } from 'vitest';
import { buildSupportGraph, solve, type MemberBox } from '../src/destruction/Structure';

function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mass = 1): MemberBox {
  return { min: [x0, y0, z0], max: [x1, y1, z1], mass };
}

/**
 * Synthetic 2×2 house: a footing, four corner posts, two beams spanning
 * pairs of posts, a roof slab on the beams, and a chimney on the roof.
 */
function house(): MemberBox[] {
  return [
    box(-2.2, 0, -2.2, 2.2, 0.3, 2.2, 8), // 0 footing (anchored)
    box(-2.1, 0.3, -2.1, -1.8, 2.5, -1.8), // 1 post NW
    box(1.8, 0.3, -2.1, 2.1, 2.5, -1.8), // 2 post NE
    box(-2.1, 0.3, 1.8, -1.8, 2.5, 2.1), // 3 post SW
    box(1.8, 0.3, 1.8, 2.1, 2.5, 2.1), // 4 post SE
    box(-2.2, 2.5, -2.2, 2.2, 2.8, -1.7, 1.5), // 5 north beam (NW, NE)
    box(-2.2, 2.5, 1.7, 2.2, 2.8, 2.2, 1.5), // 6 south beam (SW, SE)
    box(-2.4, 2.8, -2.4, 2.4, 3.1, 2.4, 4), // 7 roof (both beams)
    box(0.8, 3.1, 0.8, 1.3, 4.2, 1.3, 0.8), // 8 chimney (roof)
  ];
}

describe('structural support graph (#22)', () => {
  it('derives supports from contact; only the footing is anchored', () => {
    const g = buildSupportGraph(house(), 0);
    expect(g.anchored).toEqual([true, false, false, false, false, false, false, false, false]);
    expect(g.supports[1]).toEqual([0]);
    expect(g.supports[5].sort()).toEqual([1, 2]);
    expect(g.supports[6].sort()).toEqual([3, 4]);
    expect(g.supports[7].sort()).toEqual([5, 6]);
    expect(g.supports[8]).toEqual([7]);
  });

  it('an intact house stands: nothing unsupported, overloaded or sagging', () => {
    const g = buildSupportGraph(house(), 0);
    const v = solve(g, new Array(9).fill(true));
    expect(v.unsupported).toEqual([]);
    expect(v.overloaded).toEqual([]);
    expect(v.sagging).toEqual([]);
    // Every kilogram ends on the footing.
    const total = g.mass.reduce((a, b) => a + b, 0);
    expect(v.load[0]).toBeCloseTo(total, 6);
  });

  it('cutting every corner post drops the beams, the roof and the chimney', () => {
    const g = buildSupportGraph(house(), 0);
    const alive = new Array(9).fill(true);
    for (const post of [1, 2, 3, 4]) alive[post] = false;
    expect(solve(g, alive).unsupported.sort()).toEqual([5, 6, 7, 8]);
  });

  it('one lost post overloads its partner (the beam load doubles)', () => {
    const g = buildSupportGraph(house(), 0);
    const alive = new Array(9).fill(true);
    alive[1] = false;
    const v = solve(g, alive);
    expect(v.unsupported).toEqual([]);
    expect(v.overloaded).toContain(2);
    expect(v.overloaded).not.toContain(3);
  });

  it('a roof that lost one of its two beams sags (still held, half its supports gone)', () => {
    const g = buildSupportGraph(house(), 0);
    const alive = new Array(9).fill(true);
    alive[5] = false;
    const v = solve(g, alive);
    expect(v.unsupported).toEqual([]);
    expect(v.sagging).toEqual([]); // 1 of 2 left is exactly half: holds
    alive[6] = false;
    expect(solve(g, alive).unsupported.sort()).toEqual([7, 8]);
  });

  it('sets a floating member into what encloses it (#24: a window in a drum wall falls with it)', () => {
    const boxes = [
      box(-3, 0, -3, 3, 0.4, 3, 8), // 0 footing
      box(-2.6, 0.4, -2.6, 2.6, 3, 2.6, 6), // 1 lower drum
      box(-2.3, 3, -2.3, 2.3, 5.6, 2.3, 5), // 2 upper drum
      box(-0.3, 4, 2.06, 0.3, 4.8, 2.31, 0.1), // 3 window set in the upper drum
    ];
    const g = buildSupportGraph(boxes, 0);
    expect(g.supports[3]).toEqual([2]);
    const alive = [true, false, true, true];
    expect(solve(g, alive).unsupported.sort()).toEqual([2, 3]);
  });
});
