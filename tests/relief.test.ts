import { describe, expect, it } from 'vitest';
import { MARCH_PACE, momentOf, type Moment, type Person } from '../src/world/kingdom/people';
import { KINGDOM, kingdomFloor, kingdomPlan, onAxis } from '../src/world/kingdom/plan';
import { POSTS, RELIEF, RELIEF_ROUND } from '../src/world/kingdom/relief';
import { Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';

const terrain = new Terrain(VALLEY_LAYOUT);
const { people, city } = kingdomPlan((x, z) => terrain.baseHeightAt(x, z), 'built');
const seven = people.filter((p) => p.duty);
const at = (p: Person, t: number): Moment => momentOf(p, t, { x: 0, z: 0, yaw: 0, gone: 0, moving: false });
const near = (m: Moment, [x, z]: readonly [number, number]): number => Math.hypot(m.x - x, m.z - z);
const turn = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('the change of the guard (#283)', () => {
  it('is a captain and three pairs; each pair keeps each post in turn and marches in between', () => {
    expect(seven).toHaveLength(7);
    expect(POSTS[1].f).toBe(KINGDOM.capital.inner + 11);
    for (const p of seven.filter((q) => q.rank !== 'purple')) {
      for (const { f } of POSTS) {
        const kept = Array.from({ length: 6 }, (_, k) => [-1, 1].some((side) => near(at(p, k * RELIEF.step - 2), onAxis(f, side * POSTS.find((q) => q.f === f)!.s)) < 0.05));
        expect(kept.filter(Boolean)).toHaveLength(2);
      }
    }
  });

  it('leaves no post empty but for the change itself, and who keeps it looks out', () => {
    for (let t = 0; t < RELIEF_ROUND; t += 0.5) {
      const within = t % RELIEF.step;
      for (const { f, s } of POSTS) for (const side of [-1, 1]) {
        const keeper = seven.map((p) => at(p, t)).find((m) => near(m, onAxis(f, side * s)) < 0.1);
        if (within < RELIEF.change - 1.5 || within > RELIEF.again - 1) {
          expect(keeper, `${t} s, post ${f}`).toBeDefined();
          expect(turn(keeper!.yaw, Math.atan2(...(onAxis(1).map((v, i) => v - onAxis(0)[i]) as [number, number])))).toBeLessThan(0.05);
        }
      }
    }
  });

  it('nobody jumps, spins or walks through another, and they salute standing still', () => {
    const dt = 0.05;
    let last = seven.map((p) => ({ ...at(p, -dt) }));
    for (let t = 0; t < RELIEF_ROUND; t += dt) {
      const now = seven.map((p) => at(p, t));
      now.forEach((m, i) => {
        expect(Math.hypot(m.x - last[i].x, m.z - last[i].z), `${t.toFixed(2)} s, ${i}`).toBeLessThan(MARCH_PACE * dt * 1.05);
        if (!m.moving && !last[i].moving) expect(turn(m.yaw, last[i].yaw), `${t.toFixed(2)} s, ${i}`).toBeLessThan(0.3);
        if ((m.salute ?? Infinity) < 2.6) expect(m.moving, `${t.toFixed(2)} s, ${i} salutes`).toBe(false);
        for (let k = 0; k < i; k++) expect(Math.hypot(m.x - now[k].x, m.z - now[k].z), `${t.toFixed(2)} s, ${k} and ${i}`).toBeGreaterThan(0.95);
      });
      last = now.map((m) => ({ ...m }));
    }
  });

  it('their way is level and free: no stone, tree or idler stands on it', () => {
    const [ax, az] = onAxis(0);
    const [ux, uz] = onAxis(1).map((v, i) => v - [ax, az][i]);
    const along = (x: number, z: number): number => (x - ax) * ux + (z - az) * uz;
    const beside = (q: { x: number; z: number }): boolean => Math.abs(along(q.x, q.z) - 192) < 45 && Math.abs(-(q.x - ax) * uz + (q.z - az) * ux) < 12;
    const things = city.filter((c) => /lamp|tree|column|knight|stall|fountain/.test(c.name) && beside(c));
    const idlers = people.filter((q) => !q.walk && !q.duty && q.room === undefined && beside(q));
    const wrong = new Set<string>();
    for (let t = 0; t < RELIEF.step * 2; t += 0.5) for (const p of seven) {
      const m = at(p, t);
      const f = along(m.x, m.z);
      // From the moat on a bridge carries them.
      if (f < KINGDOM.capital.moat.from - 6 && Math.abs(kingdomFloor(m.x, m.z, terrain.baseHeightAt(m.x, m.z)) - KINGDOM.capital.innerLevel) > 0.12) wrong.add(`floor at ${f.toFixed(0)} m`);
      for (const c of things) if (Math.hypot(c.x - m.x, c.z - m.z) < 1) wrong.add(c.name);
      for (const q of idlers) if (Math.hypot(q.x - m.x, q.z - m.z) < 0.8) wrong.add(`${q.who} at ${along(q.x, q.z).toFixed(0)} m`);
    }
    expect([...wrong]).toEqual([]);
  });
});
