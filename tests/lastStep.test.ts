import { describe, expect, it } from 'vitest';
import { EARNING, LAST_STEP, STEERED, lastStep } from '../src/combat/lastStep';

const deg = Math.PI / 180;
const at = (angle: number, d: number, radius = 0.5) => ({ x: Math.sin(angle * deg) * d, z: Math.cos(angle * deg) * d, radius });

describe('the last step of a dash (#178)', () => {
  it('goes at somebody it was nearly aimed at', () => {
    expect(lastStep(0, 0, 0, 12, [at(10, 8)]) / deg).toBeCloseTo(10, 5);
    expect(lastStep(0, 0, 0, 12, [at(-10, 8)]) / deg).toBeCloseTo(-10, 5);
  });
  it('misses when the aim was well beside them', () => {
    expect(lastStep(0, 0, 0, 12, [at(25, 8)])).toBe(0);
  });
  it('never turns towards somebody it cannot reach', () => {
    expect(lastStep(0, 0, 0, 7, [at(10, 7 + LAST_STEP.beside + 0.6)])).toBe(0);
  });
  it('takes the one nearest the line, and works across the back', () => {
    expect(lastStep(0, 0, 0, 12, [at(12, 4), at(-5, 9)]) / deg).toBeCloseTo(-5, 5);
    const yaw = lastStep(0, 0, 179 * deg, 12, [at(-174, 8)]);
    expect(Math.cos(yaw - -174 * deg)).toBeCloseTo(1, 8);
  });
  it('keeps an empty dash as aimed', () => {
    expect(lastStep(3, 4, 1.2, 12, [])).toBe(1.2);
  });
  it('a chain with runs of its own does not also earn its rest back', () => {
    expect(EARNING.has('swallow')).toBe(false);
    expect(STEERED.swallow).toBeGreaterThan(0);
  });
});
