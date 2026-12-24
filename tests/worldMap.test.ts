/** #137: the world map's names never cover each other, and its places lie where the world stands them. */
import { describe, expect, it } from 'vitest';
import { layout, overlaps, type Box, type Wanted } from '../src/ui/map/layout';
import { AREAS, PLACES } from '../src/ui/map/places';
import { WORLD_HALF } from '../src/world/atlas';
import { COURT } from '../src/world/court';
import { regionAt } from '../src/world/regions';
import { SHRINE_POS } from '../src/world/Terrain';

describe('world map', () => {
  it('writes the higher rank first and never over another', () => {
    const at = (x: number): Box => ({ x, y: 0, w: 10, h: 10 });
    const wanted: Wanted[] = [
      { id: 'low', rank: 1, spots: [at(0), at(20)] },
      { id: 'high', rank: 2, spots: [at(0)] },
      { id: 'none', rank: 0, spots: [at(5), at(25)] },
      { id: 'out', rank: 3, spots: [at(95)] },
    ];
    const placed = layout(wanted, [], { x: 0, y: 0, w: 100, h: 100 });
    expect(placed.get('high')).toEqual(at(0));
    expect(placed.get('low')).toEqual(at(20));
    expect(placed.has('none')).toBe(false);
    expect(placed.has('out')).toBe(false);
    const boxes = [...placed.values()];
    expect(boxes.some((a, i) => boxes.some((b, j) => i < j && overlaps(a, b)))).toBe(false);
  });

  it('takes its places from the world', () => {
    for (const id of ['verdant', 'tide', 'sun'] as const) expect(PLACES.find((p) => p.id === id)).toMatchObject(SHRINE_POS[id]);
    expect(PLACES.find((p) => p.id === 'court')).toMatchObject({ x: COURT.x, z: COURT.z });
    for (const place of [...PLACES, ...AREAS]) expect(Math.max(Math.abs(place.x), Math.abs(place.z)), place.id).toBeLessThan(WORLD_HALF);
  });

  it('writes each land’s name in that land', () => {
    for (const area of AREAS) {
      if (area.id === 'sea' || area.id === 'halo-fields' || area.id === 'sundered-spires') continue;
      expect(regionAt(area.x, area.z).id, area.id).toBe(area.id);
    }
  });
});
