import { describe, expect, it } from 'vitest';
import { Adaptive, SHARP } from '../src/core/adaptive';

const run = (a: Adaptive, seconds: number, frame: number | ((n: number) => number)): number => {
  let changes = 0;
  for (let t = 0, n = 0; t < seconds; n++) {
    const f = typeof frame === 'number' ? frame : frame(n);
    if (a.frame(f)) changes++;
    t += f;
  }
  return changes;
};

describe('the picture gives way before the game does (#238)', () => {
  it('stays sharp at 60 Hz, and through single hitches', () => {
    const a = new Adaptive();
    expect(run(a, 60, 1 / 60)).toBe(0);
    expect(run(a, 60, (n) => (n % 9 === 0 ? 0.09 : 1 / 60))).toBe(0);
    expect(a.scale).toBe(1);
  });

  it('goes down where every frame is slow, never below its least', () => {
    const a = new Adaptive();
    run(a, 60, 1 / 30);
    expect(a.scale).toBe(SHARP.least);
  });

  it('comes back at 60 Hz once it is calm', () => {
    const a = new Adaptive();
    run(a, 60, 1 / 30);
    run(a, 120, 1 / 60);
    expect(a.scale).toBe(1);
  });

  it('does not swing to and fro where the full picture is too much', () => {
    const a = new Adaptive();
    let changes = 0;
    for (let t = 0; t < 600; ) {
      const f = a.scale > 0.9 ? 1 / 45 : 1 / 60;
      if (a.frame(f)) changes++;
      t += f;
    }
    expect(changes).toBeLessThan(14);
  });
});
