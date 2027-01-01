import { describe, expect, it } from 'vitest';
import { createItem } from '../src/game/content';
import { Pilgrim } from '../src/game/Pilgrim';
import { FightSense, FLIGHT_RULE, flightRefusal, type FlightClaim } from '../src/game/travel';
import { LOCOMOTION, LocomotionModel, canGlide, glideFall } from '../src/game/Locomotion';

const DT = 1 / 60;

describe('who may fly (#163)', () => {
  const claim = (over: Partial<FlightClaim> = {}): FlightClaim => ({ training: false, sandbox: false, stones: 3, relic: false, sealed: false, fight: false, ...over });

  it('wakes with the third stone; a sandbox journey stands in for them', () => {
    expect([0, 1, 2, 3].map((stones) => flightRefusal(claim({ stones })))).toEqual(['stones', 'stones', 'stones', null]);
    expect(flightRefusal(claim({ stones: 0, sandbox: true }))).toBeNull();
  });

  it('carries whoever wears the wind scale, by the same rules (#290)', () => {
    expect(flightRefusal(claim({ stones: 0, relic: true }))).toBeNull();
    expect(flightRefusal(claim({ stones: 0, relic: true, fight: true }))).toBe('fight');
    const hero = new Pilgrim(null, 'katana');
    const entry = hero.bag.find((e) => e.kind === 'gear' && e.item.flies)!;
    expect(hero.equipFromBag(entry.uid)).not.toBeNull();
    // Found relics never take its place, and it comes through a save once, worn.
    hero.addItem(createItem({ slot: 'charm', minRarity: 'legendary', level: 15 }));
    expect(hero.equipped.charm?.flies).toBe(true);
    const again = new Pilgrim(JSON.parse(JSON.stringify(hero.toSave())));
    expect(again.equipped.charm?.flies).toBe(true);
    expect(again.bag.some((e) => e.kind === 'gear' && e.item.flies)).toBe(false);
    // A journey from before the relic finds it in its backpack.
    const old = hero.toSave();
    old.equipped = { ...old.equipped, charm: null };
    expect(new Pilgrim(old).bag.some((e) => e.kind === 'gear' && e.item.flies)).toBe(true);
  });

  it('stays out of fights, the Court and sieges, but the Training Grounds are free', () => {
    expect(flightRefusal(claim({ fight: true }))).toBe('fight');
    expect(flightRefusal(claim({ sealed: true, sandbox: true }))).toBe('fight');
    expect(flightRefusal(claim({ stones: 1, fight: true }))).toBe('stones');
    expect(flightRefusal(claim({ training: true, stones: 0, fight: true, sealed: true }))).toBeNull();
  });

  const run = (sense: FightSense, seconds: number, hunted: boolean): void => {
    for (let t = 0; t < seconds - 1e-9; t += DT) sense.update(DT, hunted);
  };

  it('passing over a Hollow is no fight; being hunted is, and a blow is one at once', () => {
    const sense = new FightSense();
    run(sense, FLIGHT_RULE.settle * 0.7, true);
    expect(sense.on).toBe(false);
    run(sense, 0.2, false);
    run(sense, FLIGHT_RULE.settle * 0.7, true);
    expect(sense.on).toBe(false);
    run(sense, 0.3, true);
    expect(sense.on).toBe(true);
    const struck = new FightSense();
    struck.blow();
    expect(struck.on).toBe(true);
  });

  it('does not flicker: a hunt lost for a moment is still the same fight', () => {
    const sense = new FightSense();
    run(sense, 1, true);
    for (let i = 0; i < 6; i++) {
      run(sense, FLIGHT_RULE.calm * 0.8, false);
      expect(sense.on).toBe(true);
      run(sense, 0.05, true);
    }
    run(sense, FLIGHT_RULE.calm + 0.1, false);
    expect(sense.on).toBe(false);
  });
});

describe('glide (#163)', () => {
  const g = LOCOMOTION.glide;

  it('opens in a fall with room below, not in a plain jump, and stays open to the ground', () => {
    expect(canGlide(-3, 10, false)).toBe(true);
    expect(canGlide(2, 10, false)).toBe(false);
    const apex = LOCOMOTION.jump.velocity ** 2 / (2 * LOCOMOTION.jump.gravity);
    expect(apex).toBeLessThan(g.clearance);
    expect(canGlide(-1.9, 0.2, true)).toBe(true);
  });

  it('always sinks, and settles at the sink from any fall', () => {
    for (const start of [0, -4, -20]) {
      let vy = start;
      for (let i = 0; i < 180; i++) {
        vy = glideFall(vy, 30, false, DT);
        expect(vy).toBeLessThan(0);
      }
      expect(vy).toBeCloseTo(-g.sink, 1);
    }
  });

  it('called to a fight it comes down in seconds from any height, and still lands softly', () => {
    let y = 100;
    let vy = 0;
    let t = 0;
    while (y > 0 && t < 60) {
      vy = glideFall(vy, y, true, DT);
      y += vy * DT;
      t += DT;
      expect(vy).toBeGreaterThanOrEqual(-g.fastest - 1e-9);
    }
    expect(t).toBeLessThan(16);
    expect(-vy).toBeLessThan(LOCOMOTION.jump.heavyLanding / 2);
  });

  it('steers: slowly round, speed along the heading, and drifts on without input', () => {
    const m = new LocomotionModel();
    m.reset(0);
    const ahead = { dirX: 0, dirZ: 1, magnitude: 1 };
    for (let i = 0; i < 120; i++) m.glide(ahead, DT);
    expect(m.speed).toBeCloseTo(g.speed, 1);
    const side = { dirX: 1, dirZ: 0, magnitude: 1 };
    for (let i = 0; i < 30; i++) m.glide(side, DT);
    expect(m.heading).toBeCloseTo(g.turnRate * 0.5, 2);
    expect(m.speed).toBeLessThanOrEqual(g.speed + 1e-9);
    const before = m.speed;
    for (let i = 0; i < 60; i++) m.glide({ dirX: 0, dirZ: 0, magnitude: 0 }, DT);
    expect(m.speed).toBeCloseTo(before - g.decel, 1);
  });
});
