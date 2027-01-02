import { describe, expect, it } from 'vitest';
import { momentOf, outNow, wayTime, type Moment } from '../src/world/kingdom/people';
import { voiceOf } from '../src/world/kingdom/voices';
import { kingdomPlan } from '../src/world/kingdom/plan';
import { Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';

const terrain = new Terrain(VALLEY_LAYOUT);
const plan = kingdomPlan((x, z) => terrain.baseHeightAt(x, z), 'built');
const { people } = plan;
const at = (): Moment => ({ x: 0, z: 0, yaw: 0, gone: 0, moving: false });

describe("Caldrath's people (#266)", () => {
  it('fill the streets, by day more than by night, and the guards never leave', () => {
    const count = (h: number): number => people.filter((p) => outNow(p, h)).length;
    expect(people.length).toBeGreaterThan(400);
    expect(people.length).toBeLessThan(1600);
    expect(count(12)).toBeGreaterThan(count(2) * 3);
    expect(people.filter((p) => p.who === 'guard' && !p.drills).every((p) => outNow(p, 3))).toBe(true);
  });

  it('knights are met by the colour of their rank: grey and blue often, purple now and then, one red, no black (#277)', () => {
    const many = (rank: string): number => people.filter((p) => p.rank === rank).length;
    const all = people.filter((p) => p.who === 'ranked');
    expect(all.length).toBeGreaterThan(25);
    expect(all.every((p) => p.rank && outNow(p, 3))).toBe(true);
    expect(many('grey')).toBeGreaterThan(many('blue'));
    expect(many('blue')).toBeGreaterThan(many('purple') * 2);
    expect(many('purple')).toBeGreaterThanOrEqual(1);
    expect(many('red')).toBeGreaterThanOrEqual(1);
    expect(many('red')).toBeLessThanOrEqual(2);
    expect(many('black')).toBe(0);
    expect(people.filter((p) => p.who === 'rover' || p.who === 'roverf').length).toBeGreaterThan(40);
  });

  it('are the same people at the same places every time', () => {
    const again = kingdomPlan((x, z) => terrain.baseHeightAt(x, z), 'built').people;
    expect(again).toEqual(people);
  });

  it('walk without a jump and turn round without a snap', () => {
    const [a, b] = [at(), at()];
    for (const p of people.filter((q) => q.walk).slice(0, 60)) {
      const { walk: w } = p;
      const round = 2 * (wayTime(w!.sums[w!.sums.length - 1], w!.speed) + w!.pause);
      momentOf(p, 0, a);
      for (let t = 0.1; t < round + 1; t += 0.1) {
        momentOf(p, t, b);
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.2);
        expect(Math.abs(Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)))).toBeLessThan(0.75);
        Object.assign(a, b);
      }
    }
  });

  it('nobody walks through a lamp or a tree', () => {
    const things = plan.city.filter((s) => /lamp|tree/.test(s.name));
    const m = at();
    let bad = 0;
    for (const p of people.filter((q) => q.walk)) for (let t = 0; t < 120; t += 4) {
      momentOf(p, t, m);
      if (things.some((s) => Math.abs(s.x - m.x) < 0.45 && Math.abs(s.z - m.z) < 0.45)) bad++;
    }
    expect(bad).toBe(0);
  });

  it('everybody has a name, a trade and at least two things to say', () => {
    for (const p of people) {
      const v = voiceOf(p);
      expect(v.name && v.trade).toBeTruthy();
      expect(v.lines.length).toBeGreaterThan(1);
    }
    expect(new Set(people.map((p) => voiceOf(p).name)).size).toBeGreaterThan(25);
  });
});
