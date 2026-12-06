import { describe, expect, it } from 'vitest';
import { discBend, springStep, type Spring } from '../src/world/BladeGrass';

describe('blade grass discs (#51)', () => {
  const out = { x: 0, z: 0 };

  it('a positive (trample) disc bends blades away from its centre', () => {
    // Blade root 2 m east of the centre.
    const w = discBend(out, 2, 0, 3, 1, 0.4);
    expect(w).toBeGreaterThan(0);
    expect(out.x).toBeGreaterThan(0);
    expect(out.z).toBeCloseTo(0);
  });

  it('a negative (attractor) disc pulls blades toward its centre', () => {
    discBend(out, -5, 5, 12, -1, 0.4);
    expect(out.x).toBeGreaterThan(0);
    expect(out.z).toBeLessThan(0);
  });

  it('pull grows with strength and fades to nothing at the radius', () => {
    discBend(out, 6, 0, 12, -0.3, 0.4);
    const weak = -out.x;
    discBend(out, 6, 0, 12, -1, 0.4);
    const strong = -out.x;
    expect(strong).toBeGreaterThan(weak);
    expect(discBend(out, 12.5, 0, 12, -1, 0.4)).toBe(0);
    expect(out.x === 0).toBe(true);
    expect(discBend(out, 3, 0, 0, -1, 0.4)).toBe(0);
  });

  it('full strength inside the inner disc bends about 0.9 × the blade height', () => {
    discBend(out, 2, 2, 12, -1, 0.5);
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(0.45, 5);
  });
});

describe('grass spring (#51)', () => {
  it('springs back from the gather past upright and settles', () => {
    const s: Spring = { x: -1, v: 0 };
    let max = -1;
    for (let i = 0; i < 180; i++) {
      springStep(s, 0, 1 / 60);
      max = Math.max(max, s.x);
    }
    expect(max).toBeGreaterThan(0); // overshoots upright
    expect(max).toBeLessThan(0.3);
    expect(Math.abs(s.x)).toBeLessThan(0.01);
  });

  it('stays stable with long frames', () => {
    const s: Spring = { x: 0, v: 0 };
    for (let i = 0; i < 60; i++) springStep(s, -1, 0.25);
    expect(s.x).toBeCloseTo(-1, 2);
  });
});
