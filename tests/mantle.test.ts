import { describe, expect, it } from 'vitest';
import { LOCOMOTION, canMantle, mantleDuration, mantlePose } from '../src/game/Locomotion';

describe('ledge mantle (#53)', () => {
  const m = LOCOMOTION.mantle;
  const apex = (LOCOMOTION.jump.velocity * LOCOMOTION.jump.velocity) / (2 * LOCOMOTION.jump.gravity);

  it('reaches a ledge the jump alone cannot clear', () => {
    // The Training slab's terrace risers are 1.6–2.3 m; a jump tops out near 1.06 m.
    expect(apex).toBeLessThan(1.2);
    expect(canMantle(2.3, apex, 0)).toBe(true);
    expect(canMantle(1.6, 0.4, 0)).toBe(true);
  });

  it('refuses lips out of reach, too far over the take-off, or under the feet', () => {
    expect(canMantle(m.reach + 0.5, 0.3, 0)).toBe(false);
    expect(canMantle(m.maxHeight + 0.1, m.maxHeight + 0.1 - m.reach + 0.1, 0)).toBe(false);
    expect(canMantle(1, 1.05, 0)).toBe(false);
    expect(canMantle(-Infinity, 0, 0)).toBe(false);
  });

  it('measures height from the ground the jump left, not the world floor', () => {
    expect(canMantle(25.2, 24, 23)).toBe(true);
    expect(canMantle(26.2, 25, 23)).toBe(false);
  });

  it('rises first, then rolls forward, ending on the lip', () => {
    const pose = { rise: 0, forward: 0 };
    mantlePose(0, pose);
    expect(pose).toEqual({ rise: 0, forward: 0 });
    mantlePose(0.35, pose);
    expect(pose.rise).toBeGreaterThan(0.7);
    expect(pose.forward).toBe(0);
    mantlePose(1, pose);
    expect(pose.rise).toBeCloseTo(1);
    expect(pose.forward).toBeCloseTo(1);
    let last = -1;
    for (let u = 0; u <= 1.0001; u += 0.05) {
      mantlePose(u, pose);
      expect(pose.rise).toBeGreaterThanOrEqual(last - 1e-9);
      last = pose.rise;
    }
  });

  it('pulls up quicker onto lower lips', () => {
    expect(mantleDuration(0.4)).toBeLessThan(mantleDuration(m.reach));
    expect(mantleDuration(m.reach)).toBeCloseTo(m.duration);
  });
});
