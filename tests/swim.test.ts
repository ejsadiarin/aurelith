import { describe, expect, it } from 'vitest';
import { Swim, SWIM, type SwimIntent } from '../src/game/Swim';
import { SEA_PERIOD, seaHeight } from '../src/world/anime/swash';

const go = (over: Partial<SwimIntent> = {}): SwimIntent => ({ dirX: 0, dirZ: 1, magnitude: 1, fast: false, scale: 1, ...over });
function run(swim: Swim, intent: SwimIntent, seconds: number, dt = 1 / 60, bed = -20): void {
  for (let t = 0; t < seconds; t += dt) swim.step(intent, 0, bed, dt);
}

describe('swimming (#153)', () => {
  it('floats: a fall is caught and settles at the surface', () => {
    const swim = new Swim();
    swim.enter(-SWIM.hang, 0, 0, 9, 0);
    let low = 0;
    for (let i = 0; i < 300; i++) {
      swim.step(go({ magnitude: 0 }), 0, -20, 1 / 60);
      low = Math.min(low, swim.y);
    }
    expect(low).toBeLessThan(-SWIM.hang - 0.3);
    expect(low).toBeGreaterThan(-SWIM.hang - 2.5);
    expect(Math.abs(swim.y + SWIM.hang)).toBeLessThan(0.06);
  });

  it('never goes through the bed', () => {
    const swim = new Swim();
    swim.enter(-SWIM.hang, 0, 0, 12, 0);
    run(swim, go({ magnitude: 0 }), 0.5, 1 / 60, -1.6);
    expect(swim.y).toBeGreaterThanOrEqual(-1.6);
  });

  it('is slower than running, faster with sprint, and glides on', () => {
    const swim = new Swim();
    swim.enter(-SWIM.hang, 0, 0, 0, 0);
    run(swim, go(), 2);
    expect(swim.speed).toBeCloseTo(SWIM.speed, 1);
    run(swim, go({ fast: true }), 2);
    expect(swim.speed).toBeCloseTo(SWIM.sprint, 1);
    run(swim, go({ magnitude: 0 }), 0.5);
    expect(swim.speed).toBeGreaterThan(SWIM.sprint * 0.4);
    run(swim, go({ magnitude: 0 }), 5);
    expect(swim.speed).toBeLessThan(0.05);
  });

  it('dives once, under and up again, and waits before the next', () => {
    const swim = new Swim();
    swim.enter(-SWIM.hang, 0, 0, 0, 0);
    run(swim, go({ magnitude: 0 }), 1);
    expect(swim.startDive(1, 0)).toBe(true);
    expect(swim.startDive(1, 0)).toBe(false);
    run(swim, go({ magnitude: 0 }), SWIM.dive.seconds / 2);
    expect(swim.under).toBeGreaterThan(0.9);
    expect(swim.y).toBeLessThan(-SWIM.hang - 0.2);
    run(swim, go({ magnitude: 0 }), 3);
    expect(Math.abs(swim.y + SWIM.hang)).toBeLessThan(0.08);
    expect(swim.startDive(1, 0)).toBe(true);
  });

  it('holds on slow frames', () => {
    const swim = new Swim();
    swim.enter(-SWIM.hang, 0, 0, 8, 0);
    run(swim, go(), 4, 0.05);
    expect(Math.abs(swim.y + SWIM.along)).toBeLessThan(0.1);
  });
});

describe('the sea surface', () => {
  it('has no step in it, in place or in time', () => {
    for (let t = 100; t < 100 + SEA_PERIOD * 2; t += 0.37) {
      for (let off = -6; off < 90; off += 0.5) {
        const y = seaHeight(-70, off, t);
        expect(Math.abs(y)).toBeLessThan(1.7);
        expect(Math.abs(seaHeight(-70, off + 0.02, t) - y)).toBeLessThan(0.06);
        expect(Math.abs(seaHeight(-70, off, t + 0.004) - y)).toBeLessThan(0.05);
      }
    }
  });
});
