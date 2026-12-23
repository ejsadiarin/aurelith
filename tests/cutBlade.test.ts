import { describe, expect, it } from 'vitest';
import { bladePlane, isUpright, type CutBlade } from '../src/destruction/cutBlade';

/** #102: what a slash cuts lies in the plane of the blade you see. */
describe('bladePlane', () => {
  const blade = (roll: number): CutBlade => ({ roll, top: 10, rock: true });

  it('an upright blade going ahead cuts in the plane of its flight', () => {
    const p = bladePlane(blade(Math.PI / 2), 0, -1, 3, 1, 5, { x: 1, z: 0 });
    expect(isUpright(blade(Math.PI / 2))).toBe(true);
    expect(p.ny).toBeCloseTo(0);
    expect(p.nz).toBeCloseTo(0);
    // The side asked for comes loose.
    expect(p.nx).toBeCloseTo(1);
    expect(p.d).toBeCloseTo(3);
  });

  it('a level blade cuts level, a tilted one is high on its right; the top comes loose', () => {
    const level = bladePlane(blade(0), 0, 1, 0, 2, 0, { x: 1, z: 0 });
    expect(level.ny).toBeCloseTo(1);
    expect(level.d).toBeCloseTo(2);
    const tilted = bladePlane(blade(0.7), 0, 1, 0, 2, 0, { x: 1, z: 0 });
    expect(tilted.ny).toBeGreaterThan(0.5);
    // Facing +z the right is −x: the plane is higher there.
    const heightAt = (x: number): number => (tilted.d - tilted.nx * x) / tilted.ny;
    expect(heightAt(-1)).toBeGreaterThan(heightAt(1));
  });
});
