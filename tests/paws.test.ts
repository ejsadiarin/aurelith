import { describe, expect, it } from 'vitest';
import { kingdomPlan, onAxis } from '../src/world/kingdom/plan';
import { GROUPS } from '../src/world/creatures/Creatures';
import { mulberry32 } from '../src/world/noise';
import { paws } from '../src/world/kingdom/paws';

describe("Caldrath's animals (#274)", () => {
  const { city } = kingdomPlan(() => 16, 'built');
  const { open, floor } = paws(city);
  it('have the market, not its fountains, stalls or houses', () => {
    expect(open(...onAxis(330, 0), 0.7)).toBe(true);
    expect(open(...onAxis(330, 14), 0.7)).toBe(false);
    const stall = city.find((s) => s.name.startsWith('cd-stall'))!;
    expect(open(stall.x, stall.z, 0.3)).toBe(false);
    expect(open(...onAxis(260, 90), 0.7)).toBe(false);
  });
  it('are set down on free floor, every one of them', () => {
    const land = { ground: () => 16, road: (x: number, z: number) => floor(x, z) > 0, open: (x: number, z: number, b: number) => open(x, z, b) ?? false };
    for (const g of GROUPS.filter((q) => /^(market|nobles)-/.test(q.name) && q.kind !== 'songbird')) {
      const rnd = mulberry32(9);
      for (let i = 0; i < 12; i++) {
        const { body } = g.brain(rnd, land, null as never, new Set());
        expect(open(body.x, body.z, 0.3), `${g.name} at ${body.x.toFixed(0)}, ${body.z.toFixed(0)}`).toBe(true);
      }
    }
  });
  it('leave the land outside to its own rules', () => expect(open(0, 0, 1)).toBeNull());
  it('find room for a flock and for pets where they live', () => {
    for (const [f, s] of [[330, 0], [352, 2], [322, 27], [338, -27], [-60, 150]]) {
      let free = 0;
      for (let i = 0; i < 200; i++) if (open(...onAxis(f + Math.sin(i * 2.4) * Math.sqrt(i / 200) * 13, s + Math.cos(i * 2.4) * Math.sqrt(i / 200) * 13), 0.7)) free++;
      expect(free, `${f}, ${s}`).toBeGreaterThan(30);
    }
  });
});
