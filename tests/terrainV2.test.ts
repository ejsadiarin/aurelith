import { describe, expect, it } from 'vitest';
import { Terrain, CRATER_MAX_DEPTH, CRATER_MAX_RADIUS, TERRAIN_SIZE } from '../src/world/Terrain';
import { SAVE_VERSION, migrateSave } from '../src/game/Pilgrim';
import { Pilgrim } from '../src/game/Pilgrim';
import type { SaveData } from '../src/game/types';

describe('terrain v2 (#18)', () => {
  it('covers a 768 m map with walkable passes through the ring', () => {
    const terrain = new Terrain();
    expect(TERRAIN_SIZE).toBeGreaterThanOrEqual(640);
    expect(Number.isFinite(terrain.heightAt(300, -300))).toBe(true);
    // West pass: no wall between the valley and the outer lands.
    let worstStep = 0;
    let prev = terrain.heightAt(-80, 11);
    for (let x = -80; x >= -170; x -= 1) {
      const h = terrain.heightAt(x, 11);
      worstStep = Math.max(worstStep, Math.abs(h - prev));
      prev = h;
    }
    expect(worstStep).toBeLessThan(0.7);
  });

  it('carves without a cap, to the cataclysm limits', () => {
    const terrain = new Terrain();
    let ok = 0;
    for (let i = 0; i < 150; i++) {
      if (terrain.carveCrater(-60 + (i % 15) * 8, -20 + Math.floor(i / 15) * 6, 2, 0.5)) ok++;
    }
    expect(ok).toBe(150);
    const x = 150;
    const z = 150;
    const before = terrain.heightAt(x, z);
    expect(terrain.carveCrater(x, z, 40, 40)).toBe(true);
    const drop = before - terrain.heightAt(x, z);
    expect(drop).toBeGreaterThan(CRATER_MAX_DEPTH * 0.9);
    expect(drop).toBeLessThanOrEqual(CRATER_MAX_DEPTH + 0.01);
    // Untouched just outside the largest bowl and its lip.
    const far = x + CRATER_MAX_RADIUS * 1.75;
    expect(terrain.heightAt(far, z)).toBeCloseTo(terrain.baseHeightAt(far, z), 5);
  });

  it('cuts reach 120 m and 4 m deep', () => {
    const terrain = new Terrain();
    const points = Array.from({ length: 25 }, (_, i) => ({ x: -200 + i * 5, z: 200 }));
    const before = terrain.heightAt(-150, 200);
    expect(terrain.carveCut(points, 3, 9)).toBe(true);
    expect(before - terrain.heightAt(-150, 200)).toBeGreaterThan(2.5);
    const before2 = terrain.baseHeightAt(-82, 200);
    expect(before2 - terrain.heightAt(-82, 200)).toBeGreaterThan(1);
  });

  it('replaying the edit log reproduces the ground exactly', () => {
    const a = new Terrain();
    a.carveCrater(12, -30, 6, 2.5);
    a.carveCut([{ x: -20, z: 50 }, { x: 10, z: 56 }, { x: 30, z: 48 }], 2, 1.4);
    a.carveCrater(14, -27, 9, 4);
    const b = new Terrain();
    expect(b.applyEdits(JSON.parse(JSON.stringify(a.edits)))).toBe(3);
    for (let i = 0; i < 300; i++) {
      const x = -30 + (i % 20) * 3.1;
      const z = -45 + Math.floor(i / 20) * 7.3;
      expect(b.heightAt(x, z)).toBeCloseTo(a.heightAt(x, z), 5);
    }
    b.resetCraters();
    expect(b.edits.length).toBe(0);
    expect(b.heightAt(12, -30)).toBeCloseTo(b.baseHeightAt(12, -30), 5);
  });

  it('notifies reshape listeners with the touched rectangle', () => {
    const terrain = new Terrain();
    const rects: number[][] = [];
    terrain.onReshape((...r) => rects.push(r));
    terrain.carveCrater(0, 0, 5, 1);
    expect(rects.length).toBe(1);
    const [minX, minZ, maxX, maxZ] = rects[0];
    expect(minX).toBeLessThan(-5);
    expect(maxX).toBeGreaterThan(5);
    expect(maxZ - minZ).toBeLessThan(20);
  });

  it('migrates v1 saves to the current version with no world edits', () => {
    const v1 = { ...Pilgrim.makeStarterSave(), version: 1 } as SaveData;
    delete v1.world;
    const migrated = migrateSave(v1);
    expect(migrated?.version).toBe(SAVE_VERSION);
    expect(migrated?.world?.edits).toEqual([]);
    expect(migrated?.world?.ruins).toEqual([]);
    expect(migrateSave({ ...v1, version: 99 })).toBeNull();
  });

  it('migrates v2/v3 saves to v4: edits kept, no ruins or voxel edits yet (#22, #23)', () => {
    const edit = { kind: 'crater' as const, x: 1, z: 2, radius: 3, depth: 0.5, seed: 0.1 };
    const v2 = { ...Pilgrim.makeStarterSave(), version: 2, world: { version: 1 as const, edits: [edit] } } as SaveData;
    const migrated = migrateSave(v2);
    expect(migrated?.version).toBe(SAVE_VERSION);
    expect(migrated?.world?.edits).toEqual([edit]);
    expect(migrated?.world?.ruins).toEqual([]);
    const v3 = migrateSave({ ...v2, version: 3, world: { version: 1, edits: [], ruins: ['destructible-hut-2101', 7 as unknown as string] } });
    expect(v3?.world?.ruins).toEqual(['destructible-hut-2101']);
    expect(v3?.world?.voxel).toEqual([]);
    const v4 = migrateSave({ ...v2, version: 4, world: { version: 1, edits: [], ruins: [], voxel: [[0, 1, 2, 3, 4], ['x' as unknown as number]] } });
    expect(v4?.world?.voxel).toEqual([[0, 1, 2, 3, 4]]);
  });
});
