import { describe, expect, it } from 'vitest';
import { planeCrossesBox, strokePlane, touchedSpan, type StrokeSample } from '../src/destruction/SliceField';

describe('screen-drawn Cleave (#55)', () => {
  const eye = { x: 0, y: 10, z: 20 };

  it('the stroke plane holds the eye and both stroke points, normal up', () => {
    const a = { x: -5, y: 4, z: 0 };
    const b = { x: 5, y: 6, z: 0 };
    const p = strokePlane(a, b, eye)!;
    expect(p.ny).toBeGreaterThan(0);
    for (const q of [a, b, eye]) expect(p.nx * q.x + p.ny * q.y + p.nz * q.z - p.d).toBeCloseTo(0, 6);
    // Depth along the rays doesn't change the plane.
    const far = { x: eye.x + (a.x - eye.x) * 3, y: eye.y + (a.y - eye.y) * 3, z: eye.z + (a.z - eye.z) * 3 };
    const q = strokePlane(far, b, eye)!;
    expect(q.nx).toBeCloseTo(p.nx, 6);
    expect(q.d).toBeCloseTo(p.d, 6);
    expect(strokePlane(a, a, eye)).toBeNull();
  });

  it('a box is crossed only when the plane passes through it', () => {
    expect(planeCrossesBox(0, 1, 0, 3, 0, 0, 0, 1, 6)).toBe(true);
    expect(planeCrossesBox(0, 1, 0, 7, 0, 0, 0, 1, 6)).toBe(false);
    expect(planeCrossesBox(0, 1, 0, -1, 0, 0, 0, 1, 6)).toBe(false);
  });

  it('only what the stroke touched first is in its span', () => {
    const s = (x: number, y: number, z: number, hit: 0 | 1 | 2): StrokeSample => ({ x, y, z, hit });
    const samples = [s(-6, 0, -3, 1), s(-3, 1.5, 0, 2), s(-2.9, 1.5, 0.1, 2), s(0, 0, -8, 1), s(3, 1.5, 0, 2), s(6, 0, -3, 1)];
    expect(touchedSpan(samples, -3, 0, 0.8, 0, 6)).toEqual([0, 3]);
    expect(touchedSpan(samples, 3, 0, 0.8, 0, 6)).toEqual([3, 5]);
    // A tree behind the stroke's ground hit was never touched.
    expect(touchedSpan(samples, 0, -8, 0.8, 0, 6)).toBeNull();
  });
});
