import { describe, expect, it } from 'vitest';
import { islandness, LAKE, Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';
import { regionAt, REGIONS } from '../src/world/regions';
import { scatter, scatterChecksum, type ScatterSampler } from '../src/world/scatter/rules';
import { connectedParts } from '../src/world/scatter/parts';
import { sliceSoup, soupBounds, soupVolume } from '../src/destruction/Slicer';
import { NatureKit } from '../src/world/scatter/NatureKit';

const terrain = new Terrain(VALLEY_LAYOUT);
const sampler: ScatterSampler = {
  height: (x, z) => terrain.baseHeightAt(x, z),
  water: (x, z, margin) => terrain.waterMask(x, z, margin),
  path: (x, z) => terrain.pathEdge(x, z),
  blocked: (x, z, r) => terrain.isProtected(x, z, r),
  region: (x, z) => regionAt(x, z).id,
  island: (x, z) => islandness(x, z, LAKE),
};

describe('scatter (#20)', () => {
  const a = scatter(20, sampler);

  it('is deterministic: the same seed grows the same world', () => {
    const b = scatter(20, sampler);
    expect(b.length).toBe(a.length);
    expect(scatterChecksum(b)).toBe(scatterChecksum(a));
    expect(scatterChecksum(scatter(21, sampler))).not.toBe(scatterChecksum(a));
  });

  it('pins the world layout (update deliberately when retuning BIOMES)', () => {
    expect(a.length).toBeGreaterThan(3500);
    expect(scatterChecksum(a)).toMatchInlineSnapshot(`"2e124502"`);
  });

  it('keeps placements in their region, out of water and off the roads', () => {
    const ids = new Set<number>();
    for (const p of a) {
      ids.add(p.id);
      expect(p.region).toBe(regionAt(p.x, p.z).id);
      expect(terrain.waterMask(p.x, p.z, 0)).toBeLessThan(0.02);
      expect(terrain.pathEdge(p.x, p.z)).toBeGreaterThan(0);
    }
    expect(ids.size).toBe(a.length);
  });

  it('grows every outer region and a dense Whisperwood', () => {
    const count = (region: string, kind?: string): number => a.filter((p) => p.region === region && (!kind || p.kind === kind)).length;
    for (const id of Object.keys(REGIONS)) if (id !== 'halo-fields' && id !== 'sundered-spires') expect(count(id)).toBeGreaterThan(20);
    expect(count('whisperwood', 'tree')).toBeGreaterThan(800);
    // The lake islands carry groves.
    expect(a.some((p) => p.kind === 'tree' && islandness(p.x, p.z, LAKE) > 0.6)).toBe(true);
  });

  it('the procedural kit stands in for every family the rules ask for', () => {
    const kit = NatureKit.procedural();
    for (const p of a) expect(kit.pick(p.family, p.tint)).not.toBeNull();
    kit.dispose();
  });

  it('cuts a model of many pieces without inventing geometry', () => {
    // Four separate tetrahedra, far from the origin: a bad range reads past the end as (0, 0, 0).
    const one = [[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, 0], [0, 0, 1], [0, 2, 0], [0, 0, 0], [0, 2, 0], [1, 0, 0], [1, 0, 0], [0, 2, 0], [0, 0, 1]];
    const pos = new Float32Array([0, 1, 2, 3].flatMap((k) => one.flatMap(([x, y, z]) => [x + 200 + k * 3, y + 5, z + 90])));
    const { order, parts } = connectedParts(pos);
    expect([...parts]).toEqual([0, 12, 12, 12, 24, 12, 36, 12]);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    const soup = { positions: pos, colors: new Float32Array(pos.length), parts };
    const cut = sliceSoup(soup, 0, 1, 0, 6);
    for (const half of [cut.above!, cut.below!]) {
      const b = soupBounds(half);
      expect(b[0]).toBeGreaterThanOrEqual(200);
      expect(b[2]).toBeGreaterThanOrEqual(90);
    }
    expect(Math.abs(soupVolume(cut.above!)) + Math.abs(soupVolume(cut.below!))).toBeCloseTo(Math.abs(soupVolume(soup)), 2);
  });
});
