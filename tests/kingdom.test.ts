import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ZONE_BOUNDS } from '../src/world/bounds';
import { AXIS, CARRIAGE, KINGDOM, kingdomPaved, onAxis, VILLAGES } from '../src/world/kingdom/plan';
import { gaze } from '../src/world/kingdom/WhiteDragon';
import { regionAt } from '../src/world/regions';
import { scatter } from '../src/world/scatter/rules';
import { islandness, LAKE, Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';

const terrain = new Terrain(VALLEY_LAYOUT);
const height = (x: number, z: number): number => terrain.baseHeightAt(x, z);
const { capital, view } = KINGDOM;

describe('the kingdom of knights (#264)', () => {
  it("the King's Way is walkable from the terrace to the castle", () => {
    const gate = Math.hypot(view.x - capital.x, view.z - capital.z);
    // Where a bridge carries the way, the land under it may drop: the river, and the moat.
    const brook = (f: number): boolean => f > gate - 90 && f < gate - 50;
    const moat = (f: number): boolean => f > capital.moat.from - 3 && f < capital.moat.to + 3;
    let walked = 0;
    for (let f = Math.floor(gate); f > capital.hill; f--) {
      if (brook(f) || brook(f - 1) || moat(f) || moat(f - 1)) continue;
      const step = Math.abs(height(...onAxis(f)) - height(...onAxis(f - 1)));
      expect(step, `${Math.round(f)} m from the castle (x ${Math.round(capital.x + AXIS.x * f)})`).toBeLessThan(0.45);
      walked++;
    }
    expect(walked).toBeGreaterThan(850);
  });

  it("the hill carries its castle, and the way arrives on the landing's level", () => {
    for (const [f, s] of [[0, 0], [50, 0], [61, 0], [52, -26], [40, 34]]) expect(height(...onAxis(f, s)), `${f}, ${s}`).toBeCloseTo(capital.hillLevel, 1);
  });

  it('the carriage road is gentle enough for a carriage', () => {
    for (let i = 1; i < CARRIAGE.length; i++) {
      const [a, b] = [CARRIAGE[i - 1].at, CARRIAGE[i].at];
      const rise = Math.abs(height(...b) - height(...a)) / Math.hypot(b[0] - a[0], b[1] - a[1]);
      expect(rise, `piece ${i}`).toBeLessThan(0.22);
    }
  });

  it('nothing grows on its paving', () => {
    const plants = scatter(20, {
      height,
      water: (x, z, margin) => terrain.waterMask(x, z, margin),
      path: (x, z) => terrain.pathEdge(x, z),
      blocked: (x, z, r) => terrain.isProtected(x, z, r),
      region: (x, z) => regionAt(x, z).id,
      island: (x, z) => islandness(x, z, LAKE),
    });
    expect(plants.some((p) => p.x < -900)).toBe(true);
    expect(plants.filter((p) => kingdomPaved(p.x, p.z)).map((p) => `${p.family} ${Math.round(p.x)}, ${Math.round(p.z)}`)).toEqual([]);
  });

  it('one can walk to all of it, and the Training Grounds stay as they were', () => {
    const { valley, training } = ZONE_BOUNDS;
    const places = [...VILLAGES.map((v) => ({ x: v.x, z: v.z, r: 0 })), capital];
    for (const p of places) {
      expect(p.x - p.r).toBeGreaterThan(valley.xMin + valley.soft);
      expect(p.z - p.r).toBeGreaterThan(valley.zMin + valley.soft);
      expect(p.z + p.r).toBeLessThan(valley.zMax - valley.soft);
    }
    expect(training.xMin).toBe(-training.x);
  });
});

describe('the white dragon watches (#265)', () => {
  const head = new Vector3(0, 8, 6);
  const at = (deg: number, r = 14): { side: number; down: number } => gaze(head, new Vector3(Math.sin((deg * Math.PI) / 180) * r, 2, 6 + Math.cos((deg * Math.PI) / 180) * r));

  it('turns to whoever stands before it, down to them, and no farther than its neck allows', () => {
    expect(at(0).side).toBeCloseTo(0);
    expect(at(40).side).toBeCloseTo((40 * Math.PI) / 180);
    expect(at(-40).side).toBeCloseTo(-at(40).side);
    expect(at(0).down).toBeGreaterThan(0.3);
    expect(at(100).side).toBeCloseTo(at(80).side);
  });

  it('never jumps while one walks once round it, also right behind it', () => {
    for (let deg = -180; deg < 180; deg++) expect(Math.abs(at(deg + 1).side - at(deg).side)).toBeLessThan(0.06);
    expect(Math.abs(at(179).side)).toBeLessThan(0.001);
  });
});
