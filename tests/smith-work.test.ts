import { describe, expect, it } from 'vitest';
import { BLOW, FORGE, resting, ROUND, SmithRound, SPOTS, standsAt, swingOf, type Act } from '../src/world/kingdom/smithWork';

const DT = 1 / 60;
const run = (round: SmithRound, seconds: number, hour = 11, held = false): { blows: number; acts: Set<Act> } => {
  let blows = 0;
  const acts = new Set<Act>();
  for (let t = 0; t < seconds; t += DT) {
    if (round.update(DT, hour, held)) blows++;
    if (!round.walks) acts.add(round.act);
  }
  return { blows, acts };
};

describe("the smith's day (#285)", () => {
  it('goes the whole round: every blow heard once, whatever the frame rate', () => {
    const wanted = ROUND.filter((r) => r.act === 'strike').reduce((n, r) => n + Math.round(r.seconds / BLOW.every), 0);
    for (const fps of [24, 60, 144]) {
      const round = new SmithRound();
      let [blows, t] = [0, 0];
      for (let away = false; !(away && round.act === 'strike' && !round.walks) && t < 90; t += 1 / fps) {
        if (round.update(1 / fps, 11, false)) blows++;
        away ||= round.act === 'heat';
      }
      expect(blows, `${fps} fps`).toBe(wanted);
      expect(round.heat).toBeGreaterThan(0.95);
    }
  });
  it('the hammer is down when the blow lands, and up before it', () => {
    expect(swingOf(BLOW.lands)).toBeCloseTo(1);
    expect(swingOf(0.55)).toBe(0);
    for (let t = 0; t < BLOW.every; t += 0.01) expect(swingOf(t)).toBeGreaterThanOrEqual(0);
    expect(Math.abs(swingOf(BLOW.every) - swingOf(0))).toBeLessThan(0.05);
  });
  it('sits down at dusk and goes back to work in the morning', () => {
    const round = new SmithRound();
    run(round, 12, 21);
    expect([round.act, round.walks]).toEqual(['rest', false]);
    expect(Math.hypot(round.x - SPOTS.keg.x, round.z - SPOTS.keg.z)).toBeLessThan(0.01);
    expect(run(round, 60, 21).blows).toBe(0);
    expect(run(round, 60, 9).blows).toBeGreaterThan(10);
    expect(resting(2)).toBe(true);
    expect(resting(12)).toBe(false);
  });
  it('lays the hammer down for whoever talks to him, once the blow is struck', () => {
    const round = new SmithRound();
    run(round, 0.6);
    expect(run(round, 5, 11, true).blows).toBe(1);
    expect(run(round, 5, 21, true).acts.has('rest')).toBe(false);
    expect(run(round, 5).blows).toBeGreaterThan(2);
  });
  it('stands on his block before the anvil and on the floor elsewhere', () => {
    expect(standsAt(SPOTS.anvil.x, SPOTS.anvil.z)).toBeCloseTo(FORGE.floor + FORGE.block);
    for (const at of [SPOTS.fire, SPOTS.keg]) expect(standsAt(at.x, at.z)).toBeCloseTo(FORGE.floor);
  });
});
