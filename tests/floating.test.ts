import { describe, expect, it } from 'vitest';
import { inland } from '../src/world/atlas';
import { carry, floatStep, floorAt, halfWidth, onBoard, ROWBOAT, SAILBOAT, type Hull, type Mooring, type Pose, type WaterAt } from '../src/world/anime/floating';
import { PIER } from '../src/world/anime/sites';
import { seaHeight } from '../src/world/anime/swash';

const still = (x: number, z: number): Pose => ({ x, y: 0, z, yaw: 0, pitch: 0, roll: 0 });
const moored: Mooring = { x: 0, z: 0, yaw: 0, rope: 0.25 };
const run = (pose: Pose, water: WaterAt, seconds: number, hull: Hull = ROWBOAT, mooring = moored): Pose => {
  for (let i = 1; i <= seconds * 60; i++) floatStep(pose, hull, mooring, water, i / 60, 1 / 60);
  return pose;
};

describe('floating hulls (#175)', () => {
  it('sits level on flat water and rises with it', () => {
    const p = run(still(0, 0), () => 0.4, 4);
    expect(p.y).toBeCloseTo(0.4 - ROWBOAT.sink, 2);
    expect(p.pitch).toBeCloseTo(0, 5);
    expect(p.roll).toBeCloseTo(0, 5);
  });

  it('lifts the bow where the water is high, and the side likewise', () => {
    expect(run(still(0, 0), (x) => 0.1 * x, 3).pitch).toBeCloseTo(Math.atan(0.1), 1);
    const p = run(still(0, 0), (_x, z) => 0.1 * z, 3);
    const spot = onBoard(p, ROWBOAT, p.x, p.z + 0.4)!;
    expect(floorAt(p, ROWBOAT, spot)).toBeGreaterThan(floorAt(p, ROWBOAT, { x: spot.x, z: 0 }));
  });

  it('follows with weight, not at once', () => {
    const p = still(0, 0);
    floatStep(p, SAILBOAT, moored, () => 0.2, 1, 1 / 60);
    expect(p.y).toBeGreaterThan(-SAILBOAT.sink * 0.1);
    expect(p.y).toBeLessThan(0.02);
  });

  it('is held by its rope', () => {
    const p = run(still(0, 0), (x) => 0.5 * x, 8);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(moored.rope + 1e-6);
  });

  it('never lets the sea by the pier over its planks', () => {
    const sea: WaterAt = (x, z, t) => seaHeight(x, -inland(x, z), t);
    const head = PIER.z + PIER.length;
    for (const [hull, mooring] of [
      [ROWBOAT, { x: PIER.x - 5.6, z: head + 1.5, yaw: 0.5, rope: 0.22 }],
      [SAILBOAT, { x: PIER.x + 6.4, z: head + 1.5, yaw: 1.72, rope: 0.3 }],
    ] as const) {
      const p = still(mooring.x, mooring.z);
      p.yaw = mooring.yaw;
      let least = Infinity;
      for (let i = 0; i <= 120 * 30; i++) {
        const t = i / 30;
        floatStep(p, hull, mooring, sea, t, i ? 1 / 30 : 0);
        for (let q = -0.9; q <= 0.9; q += 0.15) {
          for (const side of [-1, 0, 1]) {
            const x = q * hull.halfLength;
            const z = side * halfWidth(hull, q);
            const planks = p.y + hull.gunwale + Math.tan(p.pitch) * x - Math.tan(p.roll) * z;
            const c = Math.cos(p.yaw);
            const s = Math.sin(p.yaw);
            least = Math.min(least, planks - sea(p.x + x * c + z * s, p.z - x * s + z * c, t));
          }
        }
      }
      expect(least).toBeGreaterThan(0.04);
    }
  });

  it('takes standing feet along, and leaves others be', () => {
    const was = still(0, 0);
    const now: Pose = { x: 0.2, y: 0.3, z: -0.1, yaw: 0.4, pitch: 0.05, roll: -0.08 };
    const feet = { x: 0.5, y: ROWBOAT.floor, z: 0.2 };
    expect(carry(was, now, ROWBOAT, feet)).toBe(true);
    const spot = onBoard(now, ROWBOAT, feet.x, feet.z)!;
    expect(spot.x).toBeCloseTo(0.5);
    expect(spot.z).toBeCloseTo(0.2);
    expect(feet.y).toBeCloseTo(floorAt(now, ROWBOAT, spot));
    expect(carry(was, now, ROWBOAT, { x: 0.5, y: 1.2, z: 0 })).toBe(false);
    expect(carry(was, now, ROWBOAT, { x: 3, y: ROWBOAT.floor, z: 0 })).toBe(false);
  });
});
