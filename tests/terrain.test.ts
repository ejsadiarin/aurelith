import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/Terrain';

describe('terrain deformation math', () => {
  it('samples the same height twice and clamps out-of-bounds coordinates', () => {
    const terrain = new Terrain();
    const a = terrain.heightAt(3, 7);
    const b = terrain.heightAt(3, 7);
    expect(a).toBe(b);
    expect(Number.isFinite(terrain.heightAt(10000, -10000))).toBe(true);
  });

  it('carves a crater below the original surface and restores it on reset', () => {
    const terrain = new Terrain();
    const x = 4;
    const z = 4;
    const before = terrain.heightAt(x, z);
    const carved = terrain.carveCrater(x, z, 4, 1);
    expect(carved).toBe(true);
    const after = terrain.heightAt(x, z);
    expect(after).toBeLessThan(before - 0.3);
    expect(terrain.craterCount).toBe(1);
    terrain.resetCraters();
    expect(terrain.craterCount).toBe(0);
    expect(terrain.heightAt(x, z)).toBeCloseTo(before, 4);
  });

  it('carves a continuous cut along a path and restores it', () => {
    const terrain = new Terrain();
    const before = terrain.heightAt(-3, 9);
    const carved = terrain.carveCut(
      [
        { x: -8, z: 9 },
        { x: 2, z: 9 },
      ],
      1.2,
      0.8,
    );
    expect(carved).toBe(true);
    expect(terrain.cutCount).toBe(1);
    expect(terrain.heightAt(-3, 9)).toBeLessThan(before - 0.15);
    terrain.resetCraters();
    expect(terrain.cutCount).toBe(0);
    expect(terrain.heightAt(-3, 9)).toBeCloseTo(before, 4);
  });

  it('rejects out-of-bounds craters without mutating the surface', () => {
    const terrain = new Terrain();
    const before = terrain.heightAt(0, 0);
    expect(terrain.carveCrater(9999, 9999, 4, 1)).toBe(false);
    expect(terrain.craterCount).toBe(0);
    expect(terrain.heightAt(0, 0)).toBe(before);
  });
});
