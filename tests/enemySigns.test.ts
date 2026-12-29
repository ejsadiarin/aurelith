import { describe, expect, it } from 'vitest';
import { SEEN, signScale, signShare } from '../src/visuals/hollow/EnemySigns';

describe('enemy signs (#250)', () => {
  it('grow with the distance so that a name stays readable, up to a limit', () => {
    expect(signScale(3)).toBe(1);
    expect(signScale(18)).toBeCloseTo(2);
    expect(signScale(500)).toBe(signScale(60));
  });

  it('are whole near by, gone far off, and carry further in a fight', () => {
    expect(signShare(12, false)).toBe(1);
    expect(signShare(SEEN.idle[1], false)).toBe(0);
    expect(signShare(SEEN.idle[1], true)).toBe(1);
    expect(signShare(200, true)).toBe(0);
  });
});
