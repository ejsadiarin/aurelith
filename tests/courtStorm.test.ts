import { describe, expect, it } from 'vitest';
import { CourtStorm } from '../src/core/CourtStorm';
import { ARRIVAL_LENGTH, BEATS } from '../src/core/BossPresence';
import { RISE_AT } from '../src/visuals/boss/moves';

describe('the storm over the Hollow Court (#152)', () => {
  const run = (phase: number, seconds: number): { bolts: number; thunder: Array<{ t: number; near: boolean }>; first: number } => {
    let seed = 5;
    let t = 0;
    const out = { bolts: 0, thunder: [] as Array<{ t: number; near: boolean }>, first: -1 };
    const storm = new CourtStorm({ x: 0, z: 0 }, {
      bolt: () => { out.bolts++; if (out.first < 0) out.first = t; },
      flash: () => {},
      thunder: (_x, _z, near) => out.thunder.push({ t, near }),
      rand: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    });
    if (phase === 0) storm.strike(0, 85, 1, 0.5);
    for (; t < seconds; t += 1 / 60) storm.update(1 / 60, phase, { x: 0, z: 0 });
    return out;
  };

  it('every strike is heard, after it is seen', () => {
    const one = run(0, 3);
    expect(one.bolts).toBe(1);
    expect(one.thunder).toHaveLength(1);
    expect(one.thunder[0].t - one.first).toBeCloseTo(0.5, 1);
    const long = run(1, 120);
    expect(long.bolts - long.thunder.length).toBeLessThanOrEqual(1);
    expect(long.bolts).toBeGreaterThan(8);
  });

  it('closes in with the phases', () => {
    expect(run(3, 60).bolts).toBeGreaterThan(run(1, 60).bolts * 1.6);
  });

  it('the arrival is never long without a sound of the Warden, and its beats are in order', () => {
    const at = BEATS.map(([t]) => t);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeLessThan(1.7);
    expect(at[at.length - 1]).toBeLessThan(ARRIVAL_LENGTH);
    const draw = BEATS.find(([, id]) => id === 'draw')![0];
    // The iron comes free in the sound (1.75 s in) as the point leaves the floor.
    expect(draw + 1.75).toBeCloseTo(RISE_AT.free, 1);
    // The sky's sound breaks (1.5 s in) as the sword stands.
    expect(BEATS.find(([, id]) => id === 'turn')![0] + 1.5).toBeCloseTo(RISE_AT.sky, 1);
  });
});
