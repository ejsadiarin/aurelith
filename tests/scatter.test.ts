import { describe, expect, it } from 'vitest';
import { islandness, LAKE, Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';
import { regionAt, REGIONS } from '../src/world/regions';
import { scatter, scatterChecksum, type ScatterSampler } from '../src/world/scatter/rules';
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
    expect(scatterChecksum(a)).toMatchInlineSnapshot(`"3671e780"`);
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
});
