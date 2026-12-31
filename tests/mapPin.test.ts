import { describe, expect, it } from 'vitest';
import { distanceText, onEdge, readPin } from '../src/ui/map/pin';
import { insideCapital, mayTravel } from '../src/game/travel';
import { migrateSave, Pilgrim, SAVE_VERSION } from '../src/game/Pilgrim';
import type { SaveData } from '../src/game/types';
import { KINGDOM_AREAS, KINGDOM_PLACES, PLACES } from '../src/ui/map/places';
import { AXIS, KINGDOM, kingdomPlan, onAxis } from '../src/world/kingdom/plan';

describe('the pin on the map (#253)', () => {
  it('reads back only what is a pin', () => {
    expect(readPin('{"x":3,"z":-4,"name":"Emberwick"}')).toEqual({ x: 3, z: -4, name: 'Emberwick' });
    for (const bad of [null, '', 'x', '{}', '{"x":"3","z":1}', 'null']) expect(readPin(bad)).toBeNull();
  });

  it('says the way in steps of five metres', () => {
    expect([distanceText(2), distanceText(143), distanceText(1240)]).toEqual(['0 m', '145 m', '1.2 km']);
  });

  it('stands on the spot in view, and on the edge toward it when not', () => {
    expect(onEdge(100, -50, false, 400, 200)).toEqual({ x: 100, y: -50, out: false });
    const right = onEdge(4000, 0, false, 400, 200);
    expect([right.x, right.out]).toEqual([400, true]);
    // Straight behind: at the foot of the picture.
    const back = onEdge(0, 0, true, 400, 200);
    expect([Math.round(Math.abs(back.x)), Math.round(back.y), back.out]).toEqual([0, 200, true]);
  });

  it('takes the hero to the towns, near the place itself', () => {
    const towns = PLACES.filter((p) => p.travel);
    expect(towns.map((p) => p.id).sort()).toEqual(['emberwick', 'highbell', 'lastlight']);
    for (const { x, z, travel } of towns) expect(Math.hypot(travel!.x - x, travel!.z - z)).toBeLessThan(90);
  });
});

describe('travel to the capital (#265)', () => {
  const gate = KINGDOM_PLACES.find((p) => p.id === 'gate')!;
  const { travel } = gate;

  it('is open only to who has been inside the walls', () => {
    expect(mayTravel(travel!, { capital: false })).toBe(false);
    expect(mayTravel(travel!, { capital: true })).toBe(true);
    expect(KINGDOM_AREAS[0].travel).toBe(travel);
    for (const p of PLACES) if (p.travel) expect(mayTravel(p.travel, { capital: false }), p.id).toBe(true);
  });

  it('counts as visited behind the gate, not before it', () => {
    const { r } = KINGDOM.capital;
    for (const f of [r + 60, r + 16, r]) expect(insideCapital(...onAxis(f)), `${f} m`).toBe(false);
    for (const f of [r - 20, 200, 0, -300]) expect(insideCapital(...onAxis(f)), `${f} m`).toBe(true);
  });

  it('sets the hero down on the open street behind the gate, looking at the castle', () => {
    const { x, z, facing } = travel!;
    expect(insideCapital(x, z)).toBe(true);
    expect(Math.sin(facing) * -AXIS.x + Math.cos(facing) * -AXIS.z).toBeCloseTo(1, 5);
    const near = kingdomPlan(() => 16, 'built').city.filter((s) => Math.hypot(s.x - x, s.z - z) < 5);
    expect(near.map((s) => s.name)).toEqual([]);
  });

  it('is kept in the save; an older save knows it by the dragon', () => {
    const hero = new Pilgrim(Pilgrim.makeStarterSave());
    expect(hero.capitalSeen).toBe(false);
    hero.capitalSeen = true;
    expect(new Pilgrim(hero.toSave()).capitalSeen).toBe(true);
    for (const met of [true, false, undefined]) {
      const old = { ...hero.toSave(), version: 20, dragonMet: met } as SaveData;
      delete old.capitalSeen;
      const save = migrateSave(old)!;
      expect(save.version).toBe(SAVE_VERSION);
      expect([save.dragonMet, new Pilgrim(save).capitalSeen]).toEqual([met, met === true]);
    }
  });
});
