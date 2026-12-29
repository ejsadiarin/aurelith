import { describe, expect, it } from 'vitest';
import { HOME, homeGrass, homeMesh, homeOffer, homeSolids, homeToWorld, HOME_WAY, inDoorway, insideHome, REST_SPOTS, worldToHome, type Solid } from '../src/world/village/home';
import { TOWN } from '../src/world/town';
import { LASTLIGHT, lastlightPlacements, TOWN_LAMPS } from '../src/world/village/Lastlight';

/** The hero's body (`World.playerMover`): from a step over the feet up to the crown. */
const BODY = { r: 0.38, from: 0.36, to: 1.95 };
const hits = (s: Solid, x: number, z: number, feet: number): boolean =>
  Math.abs(s[1] - (feet + (BODY.from + BODY.to) / 2)) < s[4] / 2 + (BODY.to - BODY.from) / 2 - 0.01 &&
  Math.hypot(Math.max(0, Math.abs(x - s[0]) - s[3] / 2), Math.max(0, Math.abs(z - s[2]) - s[5] / 2)) < BODY.r;
const free = (x: number, z: number, feet: number = HOME.floor): boolean => !homeSolids().some((s) => hits(s, x, z, feet));

/** Everywhere one can walk to in the room from (x, z), on a 10 cm grid. */
function reach(x0: number, z0: number): Set<string> {
  const seen = new Set<string>();
  const queue: Array<[number, number]> = [[Math.round(x0 * 10), Math.round(z0 * 10)]];
  while (queue.length) {
    const [i, k] = queue.pop()!;
    const key = `${i},${k}`;
    if (seen.has(key) || Math.abs(i) > 60 || Math.abs(k) > 60 || !free(i / 10, k / 10)) continue;
    seen.add(key);
    queue.push([i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]);
  }
  return seen;
}

describe('the house one can walk into (#236)', () => {
  it('its places go into the world and back', () => {
    const at = homeToWorld(1.3, -2.1);
    const back = worldToHome(at.x, at.z);
    expect(back.x).toBeCloseTo(1.3);
    expect(back.z).toBeCloseTo(-2.1);
    // The front looks at the circle.
    const out = homeToWorld(0, 10);
    expect(Math.hypot(out.x - TOWN.x, out.z - TOWN.z)).toBeLessThan(Math.hypot(HOME.x - TOWN.x, HOME.z - TOWN.z) - 9.9);
  });

  it('lets a tall hero through the door and nowhere else', () => {
    const walked = reach(HOME.door.x, HOME.halfZ + 2.5);
    expect(walked.has('2,0')).toBe(true);
    expect(HOME.door.high).toBeGreaterThan(2.1);
    // With the doorway stopped up there is no other way in.
    const { x, wide, high } = HOME.door;
    const shut: Solid = [x, HOME.floor + high / 2, HOME.halfZ - HOME.wall / 2, wide, high, 0.12];
    const seen = new Set<string>();
    const queue: Array<[number, number]> = [[2, Math.round((HOME.halfZ + 2.5) * 10)]];
    while (queue.length) {
      const [i, k] = queue.pop()!;
      const key = `${i},${k}`;
      if (seen.has(key) || Math.abs(i) > 60 || Math.abs(k) > 60 || !free(i / 10, k / 10) || hits(shut, i / 10, k / 10, HOME.floor)) continue;
      seen.add(key);
      queue.push([i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]);
    }
    expect(seen.size).toBeGreaterThan(500);
    expect(seen.has('2,0')).toBe(false);
  });

  it('couch and bed can be walked to, and are offered there', () => {
    const walked = reach(0.2, 0);
    for (const spot of REST_SPOTS) {
      const from = [...walked].map((k) => k.split(',').map((v) => Number(v) / 10)).find(([x, z]) => {
        if (Math.abs(x) > HOME.halfX || Math.abs(z) > HOME.halfZ) return false;
        const at = homeToWorld(x, z);
        const offer = homeOffer(at.x, at.z);
        return offer !== null && 'rest' in offer && offer.rest === spot;
      });
      expect(from, spot.kind).toBeDefined();
      // The hips lie over something solid, close above it.
      const under = Math.max(...homeSolids().filter((s) => Math.abs(spot.x - s[0]) < s[3] / 2 && Math.abs(spot.z - s[2]) < s[5] / 2 && s[1] + s[4] / 2 < 2).map((s) => s[1] + s[4] / 2));
      expect(HOME.floor + spot.y - under).toBeGreaterThan(0.05);
      expect(HOME.floor + spot.y - under).toBeLessThan(0.25);
    }
  });

  it('offers the door from both sides, and nothing through a wall', () => {
    for (const z of [HOME.halfZ + 1.2, HOME.halfZ - 1.4]) {
      const at = homeToWorld(HOME.door.x, z);
      expect(homeOffer(at.x, at.z)).toHaveProperty('door');
    }
    const behind = homeToWorld(1.15, -HOME.halfZ - 0.5);
    expect(homeOffer(behind.x, behind.z)).toBeNull();
    const sill = homeToWorld(HOME.door.x, HOME.halfZ - 0.1);
    expect(inDoorway(sill.x, sill.z)).toBe(true);
    const room = homeToWorld(0.2, 0.5);
    expect(inDoorway(room.x, room.z)).toBe(false);
    expect(insideHome(room.x, room.z)).toBe(true);
  });

  it('stands clear of its neighbours, the lamps and the ways of the folk; nothing grows in it', () => {
    for (const p of lastlightPlacements()) {
      if (['cottage', 'inn', 'chapel'].includes(p.kind)) expect(Math.hypot(p.x - HOME.x, p.z - HOME.z), p.kind).toBeGreaterThan(9.5);
      else if (p.kind !== 'fence') {
        const at = worldToHome(p.x, p.z);
        expect(Math.abs(at.x) < HOME.halfX + 0.7 && Math.abs(at.z) < HOME.halfZ + 1.2, p.kind).toBe(false);
        for (const [x, z] of HOME_WAY) expect(Math.hypot(at.x - x, at.z - z), p.kind).toBeGreaterThan(1.3);
      }
    }
    for (const [x, z] of [...TOWN_LAMPS, ...LASTLIGHT.street]) expect(Math.hypot(TOWN.x + x - HOME.x, TOWN.z + z - HOME.z)).toBeGreaterThan(HOME.radius);
    const room = homeToWorld(1, 1);
    expect(homeGrass(room.x, room.z)).toBe(0);
    const meadow = homeToWorld(8, 8);
    expect(homeGrass(meadow.x, meadow.z)).toBe(1);
  });

  it('is a closed mesh of whole triangles', () => {
    const { v, index } = homeMesh();
    expect(index.length % 3).toBe(0);
    expect(Math.max(...index)).toBe(v.length / 3 - 1);
    expect([...v].every(Number.isFinite)).toBe(true);
  });
});
