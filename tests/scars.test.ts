import { afterEach, describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/Terrain';
import { SCAR_LIFE, Scars, shownDepth } from '../src/world/terrain/Scars';

describe('the healing world (Scars)', () => {
  const scars = new Scars();
  afterEach(() => scars.clear());

  it('opens a crater for the eye only', () => {
    const terrain = new Terrain();
    terrain.scars = scars;
    const before = terrain.heightAt(20, 30);
    expect(terrain.carveCrater(20, 30, 3, 1.2)).toBe(true);
    expect(terrain.heightAt(20, 30)).toBe(before);
    expect(terrain.edits.length).toBe(0);
    expect(scars.depthAt(20, 30)).toBeGreaterThan(0.4);
    expect(scars.depthAt(32, 30)).toBe(0);
  });

  it('closes by itself, slowly at first', () => {
    const terrain = new Terrain();
    terrain.scars = scars;
    terrain.carveCrater(20, 30, 3, 1.2);
    const deep = scars.depthAt(20, 30);
    for (let t = 0; t < 2; t += 0.05) scars.update(0.05, 20, 30);
    expect(scars.depthAt(20, 30)).toBeCloseTo(deep, 2);
    for (let t = 0; t < SCAR_LIFE; t += 0.05) scars.update(0.05, 20, 30);
    expect(scars.depthAt(20, 30)).toBe(0);
    expect(scars.open).toBe(false);
  });

  it('opens a trench step by step and keeps the ground under the caster', () => {
    const terrain = new Terrain();
    terrain.scars = scars;
    const cut = terrain.openCut([{ x: 0, z: 20 }, { x: 0, z: 40 }], 2, 1.5, { x: 0, z: 20 });
    expect(cut).not.toBeNull();
    cut!.carve(10);
    expect(scars.depthAt(0, 28)).toBeGreaterThan(0.3);
    expect(scars.depthAt(0, 36)).toBe(0);
    cut!.carve(cut!.length);
    expect(scars.depthAt(0, 36)).toBeGreaterThan(0.3);
    expect(Math.abs(scars.depthAt(0, 20.5))).toBeLessThan(0.02);
    expect(terrain.cutCount).toBe(0);
  });

  it('never shows a wound deeper than a metre', () => {
    expect(shownDepth(6)).toBeLessThan(1);
    expect(shownDepth(0.45)).toBeGreaterThan(0.25);
  });
});
