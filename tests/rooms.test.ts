import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STORES } from '../src/game/stores';
import { Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';
import { boxBody, carve, leafOf, prism } from '../src/world/kingdom/cutting';
import { FULL, lodgers } from '../src/world/kingdom/lodgers';
import { clearOf, momentOf, outNow, pastSill, type Moment } from '../src/world/kingdom/people';
import { kingdomFloor, kingdomPlan } from '../src/world/kingdom/plan';
import { doorOpens, HOUSES, landIn, outline, placesOf, roomData, roomFor, toRoom, toWorld, within, type RoomKind } from '../src/world/kingdom/rooms';
import { FORGE, SPOTS } from '../src/world/kingdom/smithWork';
import { voiceOf } from '../src/world/kingdom/voices';

const surface = (g: THREE.BufferGeometry): number => {
  const at = g.getAttribute('position');
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const many = g.index ? g.index.count : at.count;
  const n = (i: number): number => (g.index ? g.index.getX(i) : i);
  let sum = 0;
  for (let i = 0; i < many; i += 3) {
    a.fromBufferAttribute(at, n(i));
    b.fromBufferAttribute(at, n(i + 1)).sub(a);
    c.fromBufferAttribute(at, n(i + 2)).sub(a);
    sum += b.cross(c).length() / 2;
  }
  return sum;
};

describe('cutting a door out of a house (#286)', () => {
  const wall = new THREE.BoxGeometry(6, 4, 0.4, 3, 2, 1);
  it('takes the doorway and leaves the rest, no face lost and none twice', () => {
    const line = outline({ x: 0.5, half: 0.7, foot: -2, spring: -0.4, rise: 0.7 });
    const { left, taken } = carve(wall, prism(line, -0.5, 0.5));
    expect(surface(left) + surface(taken!)).toBeCloseTo(surface(wall), 3);
    const at = left.getAttribute('position');
    // No corner of what is left stands in the doorway.
    for (let i = 0; i < left.index!.count; i++) {
      const v = left.index!.getX(i);
      expect(at.getX(v) > -0.19 && at.getX(v) < 1.19 && at.getY(v) < -0.41 && at.getY(v) > -1.99).toBe(false);
    }
  });
  it('leaves alone what it does not touch', () => {
    const { left, taken } = carve(wall, boxBody(10, 10, 10, 11, 11, 11));
    expect(taken).toBeNull();
    expect(Array.from(left.index!.array)).toEqual(Array.from(wall.index!.array));
  });
  it('makes a leaf with two faces that look away from each other', () => {
    const { taken } = carve(wall, boxBody(-0.5, -2, 0.1, 0.5, 0, 0.3));
    const leaf = leafOf(taken!, -0.5, 0.2, 0.07);
    expect(surface(leaf)).toBeCloseTo(surface(taken!) * 2, 4);
    leaf.computeBoundingBox();
    expect(leaf.boundingBox!.min.x).toBeCloseTo(0, 5);
    expect(leaf.boundingBox!.max.x).toBeCloseTo(1, 5);
  });
});

const terrain = new Terrain(VALLEY_LAYOUT);
const ground = (x: number, z: number): number => terrain.baseHeightAt(x, z);
const plan = kingdomPlan(ground, 'built');
const places = placesOf(plan.city, ground);
const guests = lodgers(places, plan.city);
const kinds = [...new Set(Object.values(HOUSES).map((h) => h.kind))] as RoomKind[];

describe("the rooms behind Caldrath's doors (#286)", () => {
  it('a door opens for whoever comes, and does not flutter', () => {
    expect(doorOpens(2.5, false)).toBe(true);
    expect(doorOpens(3.3, false)).toBe(false);
    expect(doorOpens(3.3, true)).toBe(true);
    expect(doorOpens(4, true)).toBe(false);
  });

  it('a room and the world agree on where one is', () => {
    const p = places.find((q) => q.piece === 'cd-tavern')!;
    const [x, z] = toWorld(p, 1.3, -2.1);
    const [u, v] = toRoom(p, x, z);
    expect([u, v].map((k) => Math.round(k * 1000))).toEqual([1300, -2100]);
    expect(within(p, x, p.y + 0.2, z)).toBe(true);
    expect(within(p, x, p.y + 12, z)).toBe(false);
  });

  it('there are the café, the taverns and every shop of the market', () => {
    for (const kind of kinds) expect(places.some((p) => p.house.kind === kind), kind).toBe(true);
    expect(places.filter((p) => p.house.kind === 'tavern').length).toBeGreaterThan(20);
  });

  it('the land never comes through a floor: a house on the slope stays shut', () => {
    for (const p of places) expect(landIn(p, (x, z) => kingdomFloor(x, z, ground(x, z))), `${p.piece} ${p.id}`).toBeLessThan(0);
    expect(places.length).toBeLessThan(plan.city.filter((s) => HOUSES[s.name]).length);
  });

  it('one can walk in: nothing stands in the way from the street to the middle of the room', () => {
    // The hero is 0.38 to each side (`World.playerMover`), and with 4 cm of air he stuck in the smith's door (#291).
    for (const { kind, way } of Object.values(HOUSES)) {
      const [, y0, , , , z1] = roomData(kind).box;
      for (let z = way.z + 0.3; z > z1 - 1.1; z -= 0.1) expect(roomFor(kind, way.x, y0, z, 0.5), `${kind} at ${z.toFixed(1)}`).toBe(true);
    }
  });

  it('every room holds its seats, and its people have room', () => {
    for (const kind of kinds) {
      const { box: [x0, y0, z0, x1, y1, z1], seats, spots } = roomData(kind);
      for (const [x, y, z] of seats) expect(x > x0 && x < x1 && y > y0 + 0.4 && y < y1 && z > z0 && z < z1, `${kind} seat ${x},${z}`).toBe(true);
      for (const [name, list] of Object.entries(spots)) for (const [x, y, z] of list) expect(roomFor(kind, x, y, z, 0.18), `${kind} ${name} ${x},${z}`).toBe(true);
    }
  });

  it('nobody walks through a table or sits on somebody', () => {
    const m: Moment = { x: 0, z: 0, yaw: 0, gone: 0, moving: false };
    for (const g of guests) {
      const p = places[g.room!];
      if (!g.walk || g.calls) continue;
      for (let t = 0; t < 60; t += 0.5) {
        momentOf(g, t, m);
        const [x, z] = toRoom(p, m.x, m.z);
        expect(roomFor(p.house.kind, x, g.y! - p.y, z, 0.2), `${g.role} ${x.toFixed(1)},${z.toFixed(1)}`).toBe(true);
      }
    }
    for (let hour = 0; hour < 24; hour += 0.5) {
      const there = new Set<string>();
      for (const g of guests) if (outNow(g, hour) && !g.walk) {
        const key = `${g.room}:${g.x.toFixed(2)},${g.y!.toFixed(2)},${g.z.toFixed(2)}`;
        expect(there.has(key), `${key} at ${hour}`).toBe(false);
        there.add(key);
      }
    }
  });

  it('customers come in by the door, take turns at the counter, and go again (#291)', () => {
    const callers = guests.filter((g) => g.calls);
    const clear = clearOf(plan.city);
    const [m, n]: Moment[] = [0, 1].map(() => ({ x: 0, z: 0, yaw: 0, gone: 0, moving: false }));
    for (const p of places.filter((q) => !['tavern', 'cafe'].includes(q.house.kind))) {
      const mine = callers.filter((g) => g.calls!.room === p.id);
      expect(mine.length, p.piece).toBe(4);
      let [met, inside] = [0, 0];
      for (let t = 0; t < 240; t += 0.5) {
        for (const g of mine) {
          momentOf(g, t, m);
          const [x, z] = toRoom(p, m.x, m.z);
          const past = pastSill(g.calls!, m.x, m.z);
          const at = `${p.piece} ${p.id} ${x.toFixed(1)},${z.toFixed(1)}`;
          if (past > 0.1) {
            inside++;
            expect(roomFor(p.house.kind, x, g.calls!.floor - p.y, z, 0.2), at).toBe(true);
          } else if (past < -1.5) expect(clear(m.x, m.z), at).toBe(true);
          // Through the doorway itself, not its frame.
          if (Math.abs(past) < 0.5) expect(Math.abs(x - p.house.door!.x), at).toBeLessThan(0.25);
          for (const o of mine) if (o !== g) {
            momentOf(o, t, n);
            if (!m.moving && !n.moving) expect(Math.hypot(m.x - n.x, m.z - n.z), at).toBeGreaterThan(0.6);
            else if (Math.hypot(m.x - n.x, m.z - n.z) < 0.3) met++;
          }
        }
      }
      expect(inside).toBeGreaterThan(200);
      // Seldom do two brush past each other.
      expect(met, p.piece).toBeLessThan(30);
    }
  });

  it('the smith has room for his work, and whoever talks to him too (#285)', () => {
    const { floor, top, anvil } = FORGE;
    const via = { x: -3.55, z: -3.25 };
    for (const [a, b] of [[SPOTS.anvil, via], [via, SPOTS.fire], [via, SPOTS.keg]]) for (let k = 0; k <= 1; k += 0.05) {
      const [x, z] = [a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k];
      // Behind his anvil he stands as near as his arms are short.
      expect(roomFor('smith', x, floor, z, Math.hypot(x - anvil.x, z - anvil.z) < 0.9 ? 0.05 : 0.3), `${x.toFixed(2)},${z.toFixed(2)}`).toBe(true);
    }
    for (const x of [-5.2, -4.35, -3.5]) expect(roomFor('smith', x, floor, -0.9, 0.35)).toBe(true);
    // Nothing stands over the steel where the hammer comes down.
    expect(roomData('smith').solids.some(([x0, , z0, x1, y1, z1]) => x0 < anvil.x && x1 > anvil.x && z0 < anvil.z && z1 > anvil.z && y1 > top && y1 < top + 1)).toBe(false);
  });

  it('taverns are full in the evening and quiet in the morning, and there is always a free seat', () => {
    const seats = roomData('tavern').seats.length;
    for (const p of places.filter((q) => q.house.kind === 'tavern')) {
      const at = (hour: number): number => guests.filter((g) => g.room === p.id && g.role === 'drinker' && outNow(g, hour)).length;
      expect(at(20)).toBeGreaterThanOrEqual(10);
      expect(at(20)).toBeLessThanOrEqual(FULL);
      expect(at(8.8)).toBeLessThanOrEqual(3);
      expect(at(4)).toBe(0);
      expect(seats - at(20)).toBeGreaterThanOrEqual(6);
      // Somebody keeps the house as long as there are guests.
      expect(guests.some((g) => g.room === p.id && g.role === 'innkeeper' && outNow(g, 0.5))).toBe(true);
    }
  });

  it('the shops have a keeper by day, who shows what they sell', () => {
    for (const p of places.filter((q) => q.house.kind !== 'tavern')) {
      const keeper = guests.find((g) => g.room === p.id && g.pose === 'serve')!;
      expect(outNow(keeper, 12)).toBe(true);
      expect(outNow(keeper, 3)).toBe(false);
      const [first] = voiceOf(keeper, 5).talk!.topics(new Set());
      expect(first.bye && STORES[first.store!].goods.length + (STORES[first.store!].relics?.many ?? 0)).toBeGreaterThan(0);
    }
    for (const g of guests) expect(voiceOf(g).lines.length).toBeGreaterThan(1);
  });
});
