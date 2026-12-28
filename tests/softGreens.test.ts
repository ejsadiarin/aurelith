import { describe, expect, it, vi } from 'vitest';

vi.mock('postprocessing', async (original) => original());

import { softGreens } from '../src/core/PostFx';

const graded = (r: number, g: number, b: number): number[] => {
  const c = [r, g, b];
  softGreens(c);
  return c;
};

describe('soft greens (#232)', () => {
  it('gives grass and leaves their blue back, and keeps deep shade from going black', () => {
    expect(graded(0.42, 0.55, 0.05)[2]).toBeGreaterThan(0.2);
    const shade = graded(0.06, 0.23, 0.03);
    expect(shade[1]).toBeGreaterThan(0.26);
    expect(shade[2]).toBeGreaterThan(0.1);
  });

  it('leaves skin, gold, sky, water, white and glowing green as they are', () => {
    for (const c of [[0.95, 0.78, 0.68], [0.95, 0.75, 0.25], [0.3, 0.55, 0.9], [0.1, 0.55, 0.6], [1, 1, 1], [0.1, 1, 0.3]]) {
      graded(...(c as [number, number, number])).forEach((v, k) => expect(Math.abs(v - c[k])).toBeLessThan(0.03));
    }
  });

  it('keeps the night dark', () => {
    const c = [0.02, 0.07, 0.03];
    graded(c[0], c[1], c[2]).forEach((v, k) => expect(v - c[k]).toBeLessThan(0.02));
  });

  it('never steps: neighbouring colours stay neighbours', () => {
    let last = graded(0.2, 0, 0.1);
    for (let g = 0.004; g <= 1; g += 0.004) {
      const now = graded(0.2, g, 0.1);
      now.forEach((v, k) => expect(Math.abs(v - last[k])).toBeLessThan(0.03));
      last = now;
    }
  });
});
