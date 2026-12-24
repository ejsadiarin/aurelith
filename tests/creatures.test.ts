import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { Beast, Bird, newSkein, Passing, room, type BeastWays, type BirdWays, type Land, type Stir } from '../src/world/creatures/brain';
import { EYRIE, KINDS } from '../src/world/creatures/Creatures';
import { PILLARS } from '../src/world/anime/sites';
import { mulberry32 } from '../src/world/noise';

const flat: Land = { ground: () => 0, open: () => true, road: () => true };
const far: Stir = { x: 500, y: 0, z: 500, speed: 0, bang: null };
const fox: BeastWays = {
  home: { x: 0, z: 0, r: 15 }, shy: 7, bulk: 0.7, wary: 1.9, watch: 'alert', flight: 17, walk: { clip: 'walk', speed: 0.8 }, run: { clip: 'run', speed: 5.6 },
  rests: [{ clip: 'idle', for: [2, 4], often: 1 }],
};
const gull: BirdWays = {
  perches: Array.from({ length: 12 }, (_, i) => ({ x: i * 4, z: 0, ...(i % 2 ? { y: 2 } : {}) })), round: { x: 20, z: 30, r: 25, y: 12 },
  shy: 5.5, speed: 7, air: [6, 12], rest: [8, 20], stroll: 0.4, rise: 1, settle: 1,
};
const live = (brain: Beast | Bird, seconds: number, stir: Stir | (() => Stir), each?: () => void, land = flat): void => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    brain.update(1 / 60, typeof stir === 'function' ? stir() : stir, land);
    each?.();
  }
};

describe('beasts (#140)', () => {
  it('keep about their home, walk and rest', () => {
    const b = new Beast(fox, mulberry32(3), flat);
    const seen = new Set<string>();
    live(b, 180, far, () => {
      seen.add(b.body.clip);
      expect(Math.hypot(b.body.x, b.body.z)).toBeLessThan(18);
    });
    expect([...seen].sort()).toEqual(['idle', 'walk']);
  });
  it('run from someone who comes close, then come home', () => {
    const b = new Beast(fox, mulberry32(5), flat);
    const hero = { ...far, x: b.body.x + 4, z: b.body.z, speed: 5 };
    live(b, 5, hero);
    expect(Math.hypot(b.body.x - hero.x, b.body.z - hero.z)).toBeGreaterThan(12);
    live(b, 240, far);
    expect(Math.hypot(b.body.x, b.body.z)).toBeLessThan(18);
  });
  it('a loud blow scares them, a far one does not', () => {
    const b = new Beast(fox, mulberry32(8), flat);
    live(b, 0.1, { ...far, bang: { x: b.body.x + 80, z: b.body.z, age: 0 } });
    expect(b.state).not.toBe('run');
    live(b, 0.1, { ...far, bang: { x: b.body.x + 15, z: b.body.z, age: 0 } });
    expect(b.state).toBe('run');
  });
  it('a village pet comes to whoever stands still, and likes a hand (#148)', () => {
    const cat = new Beast({ ...fox, shy: 1.6, pet: { tame: true, reach: 0.95, clip: 'sit' } }, mulberry32(4), flat);
    const hero = { ...far, x: cat.body.x + 6, z: cat.body.z };
    live(cat, 14, hero);
    expect(Math.hypot(cat.body.x - hero.x, cat.body.z - hero.z)).toBeLessThan(1.2);
    expect(cat.willing(hero)).toBe(true);
    cat.pet();
    live(cat, 1, hero);
    expect([cat.state, cat.body.clip]).toEqual(['pet', 'sit']);
    live(cat, 0.1, { ...hero, bang: { x: hero.x, z: hero.z, age: 0 } });
    expect(cat.state).toBe('run');
  });
  it('a fox lets no one near who walks up, only who waits', () => {
    const ways = { ...fox, pet: { tame: false, reach: 1.15, clip: 'sit' } };
    const b = new Beast(ways, mulberry32(4), flat);
    live(b, 0.2, { ...far, x: b.body.x + 3, z: b.body.z, speed: 5 });
    expect(b.state).toBe('run');
    const c = new Beast(ways, mulberry32(4), flat);
    const hero = { ...far, x: c.body.x + 10, z: c.body.z };
    live(c, 2, hero);
    expect(c.easy).toBe(false);
    live(c, 24, hero);
    expect(c.willing(hero)).toBe(true);
  });
  it('walks round a bush on its way to someone', () => {
    const cat = new Beast({ ...fox, shy: 1.6, pet: { tame: true, reach: 0.95, clip: 'sit' } }, mulberry32(4), flat);
    const hero = { ...far, x: cat.body.x + 7, z: cat.body.z };
    const bush = { x: cat.body.x + 3.5, z: cat.body.z };
    const land: Land = { ...flat, open: (x, z) => Math.hypot(x - bush.x, z - bush.z) > 1.3 };
    live(cat, 24, hero, () => expect(land.open(cat.body.x, cat.body.z, 0)).toBe(true), land);
    expect(cat.willing(hero)).toBe(true);
  });
  it('never step into what is closed to them', () => {
    const shut: Land = { ...flat, open: (x) => x < 6 };
    const b = new Beast(fox, mulberry32(11), shut);
    live(b, 200, () => ({ ...far, x: b.body.x - 5, z: b.body.z, speed: 3 }), () => expect(b.body.x).toBeLessThan(6), shut);
  });
});

describe('birds (#140)', () => {
  it('rest, fly their round and come down again on a perch', () => {
    const taken = new Set<number>();
    const b = new Bird(gull, taken, mulberry32(4), flat);
    const seen = new Set<string>();
    let last = { ...b.body };
    live(b, 400, far, () => {
      seen.add(b.state);
      // No jumps: flight and landing are one smooth way.
      expect(Math.hypot(b.body.x - last.x, b.body.y - last.y, b.body.z - last.z)).toBeLessThan(0.35);
      expect(b.body.y).toBeGreaterThan(-0.2);
      last = { ...b.body };
    });
    for (const s of ['stand', 'rise', 'fly', 'home', 'land']) expect(seen).toContain(s);
  });
  it('two never share a perch', () => {
    const taken = new Set<number>();
    const rnd = mulberry32(6);
    const flock = Array.from({ length: 6 }, () => new Bird(gull, taken, rnd, flat));
    for (let t = 0; t < 120; t += 1 / 30) {
      for (const b of flock) b.update(1 / 30, far, flat);
      const still = flock.filter((b) => b.state === 'stand');
      for (const a of still) for (const c of still) if (a !== c) expect(Math.hypot(a.body.x - c.body.x, a.body.z - c.body.z)).toBeGreaterThan(0.05);
    }
  });
  it('take off when the hero walks up', () => {
    const b = new Bird({ ...gull, rest: [500, 900] }, new Set(), mulberry32(4), flat);
    live(b, 60, far);
    if (b.flying) return;
    live(b, 1, { ...far, x: b.body.x + 2, z: b.body.z });
    expect(b.flying).toBe(true);
  });
});

/** A pond 1 m deep, its shallows 6 to 8 m from the middle. */
const pond: Land = { ground: (x, z) => (Math.hypot(x, z) < 6 ? -1 : Math.hypot(x, z) < 8 ? -0.2 : 0.3), water: (x, z) => (Math.hypot(x, z) < 8 ? 0 : -Infinity), open: (x, z) => Math.hypot(x, z) > 8, road: () => true };

describe('at the water (#140)', () => {
  it('ducks stay afloat and off the bank, whoever comes', () => {
    const duck = new Beast({ ...fox, home: { x: 0, z: 0, r: 5 }, wet: 'swim', bulk: 0.6 }, mulberry32(3), pond);
    live(duck, 120, () => ({ ...far, x: Math.sin(duck.body.x) * 7, z: 3, speed: 3 }), () => {
      expect(duck.body.y).toBe(0);
      expect(Math.hypot(duck.body.x, duck.body.z)).toBeLessThan(6.2);
    }, pond);
  });
  it('a heron walks in the shallows, neither on land nor in the deep', () => {
    expect([room(pond, 0, 0, 0.5, 'wade'), room(pond, 7, 0, 0.5, 'wade'), room(pond, 9, 0, 0.5, 'wade')]).toEqual([false, true, false]);
    const heron = new Bird({ ...gull, perches: [{ x: 7, z: 0 }, { x: 0, z: 7 }], wet: 'wade', habits: ['peck'], rest: [300, 400] }, new Set(), mulberry32(2), pond);
    live(heron, 60, far, () => {
      if (!heron.flying) expect(room(pond, heron.body.x, heron.body.z, 0.3, 'wade')).toBe(true);
    }, pond);
  });
  it('birds stay on their perches at night', () => {
    const b = new Bird({ ...gull, rest: [2, 3] }, new Set(), mulberry32(4), flat);
    live(b, 80, { ...far, dark: 1 });
    expect(b.flying).toBe(false);
  });
});

describe('a passing skein (#140)', () => {
  const flight = (): Passing[] => {
    const one = newSkein();
    const rnd = mulberry32(5);
    return Array.from({ length: 7 }, (_, i) => new Passing(i, one, rnd));
  };
  it('comes up beside someone who flies, keeps company, never touches, and leaves', () => {
    const all = flight();
    const hero = { ...far, x: 0, y: 40, z: 0, speed: 16 };
    let near = 0;
    let close = Infinity;
    let gone = false;
    for (let t = 0; t < 80; t += 1 / 60) {
      hero.z += 16 / 60;
      for (const b of all) b.update(1 / 60, hero, flat);
      const d = Math.min(...all.map(({ body: b }) => Math.hypot(b.x - hero.x, b.y - hero.y, b.z - hero.z)));
      close = Math.min(close, d);
      if (d < 24) near += 1 / 60;
      if (near > 5 && all.every((b) => b.body.y < -400)) gone = true;
    }
    expect(near).toBeGreaterThan(12);
    expect(close).toBeGreaterThan(2);
    expect(gone).toBe(true);
  });
  it('passes high over a walker, and not at night', () => {
    const all = flight();
    let low = Infinity;
    let seen = false;
    live2(all, 60, { ...far, x: 0, y: 0, z: 0 }, (y) => {
      if (y > -400) {
        seen = true;
        low = Math.min(low, y);
      }
    });
    expect(seen).toBe(true);
    expect(low).toBeGreaterThan(25);
    const dark = flight();
    let up = false;
    live2(dark, 60, { ...far, x: 0, y: 0, z: 0, dark: 1 }, (y) => (up ||= y > -400));
    expect(up).toBe(false);
  });
});
function live2(all: Passing[], seconds: number, stir: Stir, each: (y: number) => void): void {
  for (let t = 0; t < seconds; t += 1 / 60) for (const b of all) {
    b.update(1 / 60, stir, flat);
    each(b.body.y);
  }
}

it('the eagles fly clear of every pillar', () => {
  expect(EYRIE.r).toBeGreaterThan(20);
  for (const p of PILLARS) expect(Math.hypot(p.x - EYRIE.x, p.z - EYRIE.z) - p.r).toBeGreaterThan(EYRIE.r * 1.15);
});

it('every body is there', () => {
  for (const k of KINDS) expect(existsSync(`public/assets/models/creatures/${k}.glb`)).toBe(true);
});
