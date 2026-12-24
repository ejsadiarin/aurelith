import { describe, expect, it } from 'vitest';
import { MOST, MOST_BESIDE, nameFor, sanitizeCompanions, TAMING, type Companion } from '../src/game/companions';
import { CONSUMABLES } from '../src/game/inventory';
import { migrateSave, Pilgrim, SAVE_VERSION } from '../src/game/Pilgrim';
import type { SaveData } from '../src/game/types';
import { Beast, type BeastWays, type Land, type Stir } from '../src/world/creatures/brain';
import { mulberry32 } from '../src/world/noise';

const flat: Land = { ground: () => 0, open: () => true, road: () => true };
const ways: BeastWays = {
  home: { x: 0, z: 0, r: 15 }, shy: 7, bulk: 0.7, wary: 1.9, watch: 'alert', flight: 17, walk: { clip: 'walk', speed: 0.8 }, run: { clip: 'run', speed: 5.6 },
  rests: [{ clip: 'idle', for: [2, 4], often: 1 }], pet: { tame: false, reach: 0.9, clip: 'sit' },
};
const home = { x: 300, z: 0, r: 6 };
const one = (group: string, order: Companion['order'] = 'home', index = 0): Companion => ({ group, index, kind: 'fox', name: group, order });

describe('companions (#148)', () => {
  it('every tamable animal has a food that exists, and names', () => {
    for (const t of Object.values(TAMING)) {
      expect(CONSUMABLES[t.food].food).toBeTruthy();
      expect(t.names.length).toBeGreaterThan(2);
    }
    expect(nameFor('fox', [{ ...one('a'), name: TAMING.fox.names[0] }])).toBe(TAMING.fox.names[1]);
  });
  it('a saved list is cleaned: junk, doubles, too many, too many at your side', () => {
    const raw = [one('a', 'follow'), one('a', 'follow'), null, { group: 'x' }, { ...one('b'), kind: 'gull' }, { ...one('c', 'follow'), name: '   ' }, ...Array.from({ length: 12 }, (_, i) => one(`g${i}`, 'follow'))];
    const out = sanitizeCompanions(raw);
    expect(out.length).toBe(MOST);
    expect(out.filter((c) => c.order === 'follow').length).toBe(MOST_BESIDE);
    expect(out[1].name).toBe(TAMING.fox.names[0]);
    expect(sanitizeCompanions('no')).toEqual([]);
  });
  it('they are kept in the save; older saves have none; food feeds no one but animals', () => {
    const p = new Pilgrim(null, 'mage', 'seraphine', true);
    p.companions = [one('ember-foxes', 'follow', 2)];
    p.addConsumable('fish', 2);
    const again = new Pilgrim(JSON.parse(JSON.stringify(p.toSave())) as SaveData, 'mage');
    expect(again.companions).toEqual(p.companions);
    p.hp = 1;
    const fish = p.bag.find((e) => e.kind === 'consumable' && e.id === 'fish')!;
    expect(p.useFromBag(fish.uid)).toBeNull();
    expect([p.giveFood('fish'), p.giveFood('fish'), p.giveFood('fish')]).toEqual([true, true, false]);
    const old = { ...Pilgrim.makeStarterSave(), version: 12 } as SaveData;
    expect(migrateSave(old)!.version).toBe(SAVE_VERSION);
    expect(new Pilgrim(old, 'mage').companions).toEqual([]);
  });
});

describe('at your side (#148)', () => {
  const walk = (b: Beast, stir: Stir, seconds: number, vz: number, each?: () => void, land = flat): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      stir.z += vz / 60;
      stir.speed = Math.abs(vz);
      b.update(1 / 60, stir, land);
      each?.();
    }
  };
  it('keeps up with walking and running, stops with you, and is not scared by your fights', () => {
    const b = new Beast(ways, mulberry32(3), flat);
    b.tame({ order: 'follow', home, place: 0 });
    const hero: Stir = { x: b.body.x + 2, y: 0, z: b.body.z, speed: 0, bang: null };
    walk(b, hero, 20, 1.4);
    expect(Math.hypot(b.body.x - hero.x, b.body.z - hero.z)).toBeLessThan(5);
    walk(b, hero, 20, 5.8);
    expect(Math.hypot(b.body.x - hero.x, b.body.z - hero.z)).toBeLessThan(9);
    hero.bang = { x: hero.x, z: hero.z, age: 0 };
    walk(b, hero, 6, 0);
    expect(b.state).toBe('heel');
    const d = Math.hypot(b.body.x - hero.x, b.body.z - hero.z);
    expect(d).toBeLessThan(3.2);
    expect(d).toBeGreaterThan(0.6);
  });
  it('finds you again when you are carried far away, but not in mid-air', () => {
    const b = new Beast(ways, mulberry32(3), flat);
    b.tame({ order: 'follow', home, place: 0 });
    const hero: Stir = { x: 900, y: 40, z: 0, speed: 0, bang: null };
    walk(b, hero, 3, 0);
    expect(Math.abs(b.body.x)).toBeLessThan(30);
    hero.y = 0;
    walk(b, hero, 8, 0);
    expect(Math.hypot(b.body.x - hero.x, b.body.z - hero.z)).toBeLessThan(6);
  });
  it('waits at home about its own spot, and is wild again when set free', () => {
    const b = new Beast(ways, mulberry32(3), flat);
    b.tame({ order: 'home', home, place: 0 });
    b.place(home.x, home.z, flat);
    walk(b, { x: 0, y: 0, z: 500, speed: 0, bang: null }, 90, 0, () => expect(Math.hypot(b.body.x - home.x, b.body.z - home.z)).toBeLessThan(8));
    b.free(flat);
    expect(b.master).toBeNull();
    expect(Math.hypot(b.body.x, b.body.z)).toBeLessThan(16);
    walk(b, { x: b.body.x + 2, y: 0, z: b.body.z, speed: 5, bang: null }, 0.1, 0);
    expect(b.easy).toBe(false);
  });
});
