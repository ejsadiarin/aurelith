/** #137: the world map's names never cover each other, and its places lie where the world stands them. */
import { describe, expect, it } from 'vitest';
import { layout, overlaps, type Box, type Wanted } from '../src/ui/map/layout';
import { firstAt, thin, type WorldTree } from '../src/ui/map/woods';
import { chartOf } from '../src/ui/map/kingdomChart';
import { AREAS, KINGDOM_AREAS, KINGDOM_PLACES, MARKS, PLACES } from '../src/ui/map/places';
import { pageAt, past, SHEETS } from '../src/ui/map/sheets';
import { KINGDOM, kingdomPlan, onAxis, VILLAGES } from '../src/world/kingdom/plan';
import { inland, ISLANDS, WORLD_HALF } from '../src/world/atlas';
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

describe('the kingdom’s page (#265)', () => {
  it('opens in the kingdom and nowhere else', () => {
    for (const p of KINGDOM_PLACES) expect(pageAt(p.x, p.z), p.id).toBe('kingdom');
    expect(pageAt(KINGDOM.view.x, KINGDOM.view.z)).toBe('kingdom');
    for (const p of PLACES) expect(pageAt(p.x, p.z), p.id).toBe('world');
  });

  it('holds all its places, and every village', () => {
    for (const p of [...KINGDOM_PLACES, ...KINGDOM_AREAS]) expect(past(SHEETS.kingdom, p.x, p.z), p.id).toBeLessThan(-100);
    for (const v of VILLAGES) expect(KINGDOM_PLACES.find((p) => p.id === `village-${v.id}`)).toMatchObject({ x: v.x, z: v.z, name: v.name });
    for (const id of ['world', 'kingdom'] as const) expect(MARKS[MARKS[id].sign.to].sign.to).toBe(id);
  });

  it('shows islands whole or not at all', () => {
    const { kingdom } = SHEETS;
    for (const i of ISLANDS) {
      const whole = past(kingdom, i.x, i.z) < -150 - i.r;
      expect(inland(i.x, i.z, kingdom.isles) > 0, `${i.x}`).toBe(whole);
      expect(inland(i.x, i.z)).toBeGreaterThan(0);
    }
  });

  it('takes streets, houses and water from the plan', () => {
    const chart = chartOf(kingdomPlan(() => 10, 'built'));
    expect(chart.houses.length / 6).toBeGreaterThan(1200);
    const [x, z] = onAxis(KINGDOM.capital.r - 4);
    expect(chart.kingsRoad.at(-2)).toBeCloseTo(x, 1);
    expect(chart.kingsRoad.at(-1)).toBeCloseTo(z, 1);
    expect(chart.gates.length / 4).toBe(8);
    expect([...chart.pools]).toContain(Math.fround(KINGDOM.capital.moat.to - 0.4));
    for (const list of [chart.houses, chart.trees, chart.woods, chart.fields]) expect(list.every(Number.isFinite)).toBe(true);
  });
});

describe('world map trees', () => {
  const tree = (x: number, z: number, look = 'green'): WorldTree => ({ x, z, look, scale: 1 });

  it('draws one real tree a patch, coloured by the look it wears', () => {
    const wood = [tree(1, 1, 'maple'), tree(3, 2, 'maple'), tree(5, 5, 'maple'), tree(101, 41, 'pine-snow')];
    const crowns = thin(wood, 20);
    expect(crowns).toHaveLength(2);
    for (const crown of crowns) expect(wood.some((t) => t.x === crown.x && t.z === crown.z)).toBe(true);
    expect(crowns.map((c) => c.kind)).toEqual(['maple', 'snowpine']);
    expect(thin(wood, 20, 2)).toHaveLength(1);
  });

  it('keeps the great tree, and lists crowns north first', () => {
    const crowns = thin([tree(0, 80), tree(0, -80), tree(40, 0, 'elder')], 30, 2);
    expect(crowns.map((c) => c.kind)).toEqual(['elder']);
    const many = thin([tree(0, 80), tree(0, -80), tree(40, 0)], 30);
    expect(many.map((c) => c.z)).toEqual([-80, 0, 80]);
    expect(firstAt(many, -10)).toBe(1);
    expect(firstAt(many, 200)).toBe(3);
  });
});
