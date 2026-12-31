import { describe, expect, it } from 'vitest';
import { SlopeGait, leanOn, stanceOn, strideOn } from '../src/visuals/hero/SlopeGait';

const settle = (ground: (x: number, z: number) => number, wayX = 1, moving = true): SlopeGait => {
  const s = new SlopeGait();
  for (let i = 0; i < 120; i++) s.update(1 / 60, ground, i * 0.1 * wayX, 0, wayX, 0, moving);
  return s;
};

describe('a stride on a slope', () => {
  it('is the flat one on the flat, shorter up than down, and never a jump between two slopes', () => {
    expect(strideOn(0)).toBe(1);
    expect(leanOn(0)).toBe(0);
    expect(stanceOn(0)).toBe(1);
    expect(strideOn(0.36)).toBeLessThan(strideOn(-0.36));
    for (let g = -1; g < 1; g += 0.01) expect(Math.abs(strideOn(g + 0.01) - strideOn(g))).toBeLessThan(0.01);
    expect(leanOn(0.36)).toBeGreaterThan(0.05);
    expect(leanOn(-0.36)).toBeLessThan(-0.03);
  });
  it('knows up from down by the way one goes', () => {
    const hill = (x: number): number => x * 0.3;
    expect(settle(hill).grade).toBeCloseTo(0.3, 2);
    expect(settle(hill, -1).grade).toBeCloseTo(-0.3, 2);
    expect(settle(hill, 1, false).grade).toBe(0);
    expect(settle(hill).stepped).toBeLessThan(0.05);
  });
  it('tells steps from a slope and does not take a wall or a drop for a hill', () => {
    expect(settle((x) => Math.floor(x / 0.34) * 0.12).stepped).toBeGreaterThan(0.4);
    const wall = new SlopeGait();
    for (let i = 0; i < 60; i++) wall.update(1 / 60, (x) => (x > 0.2 ? 3 : 0), 0, 0, 1, 0, true);
    expect(wall.grade).toBeCloseTo(0, 2);
  });
});
