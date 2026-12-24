import { describe, expect, it } from 'vitest';
import { HELD, lightAt, PHASES, phaseShares, wrapHour, type Light } from '../src/world/anime/hours';
import { MOOD, MOODS, MoodState, type MoodId } from '../src/world/anime/moods';

const light = (h: number): Light => lightAt(h, { x: 0, y: 1, z: 0, k: 1 });
const shares = (h: number): number[] => {
  const out = [0, 0, 0, 0];
  phaseShares(h, out);
  return out;
};

describe('the hours (#138)', () => {
  it('dawn, day, golden hour and night always make one whole, and each has its time', () => {
    for (let h = 0; h < 24; h += 0.05) {
      const s = shares(h);
      expect(Math.min(...s)).toBeGreaterThanOrEqual(-1e-9);
      expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    }
    PHASES.forEach((p, i) => expect(shares(HELD[p])[i]).toBeGreaterThan(0.9));
  });
  it('nothing jumps: neither the shares nor the light, and a light that turns fast does not shine', () => {
    for (let h = 0; h < 24; h += 0.01) {
      const [a, b] = [shares(h), shares(wrapHour(h + 0.01))];
      a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(0.02));
      const [p, q] = [light(h), light(wrapHour(h + 0.01))];
      expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(1, 5);
      expect(p.y).toBeGreaterThan(0.12);
      expect(Math.abs(p.k - q.k)).toBeLessThan(0.06);
      const turn = Math.acos(Math.min(1, p.x * q.x + p.y * q.y + p.z * q.z)) * (180 / Math.PI);
      expect(turn).toBeLessThan(p.k > 0.02 ? 0.25 : 8);
    }
  });
  it('the sun is high at noon and low in the golden hour; the moon shines at midnight', () => {
    expect(light(12.3).y).toBeGreaterThan(0.8);
    expect(light(HELD.gold).y).toBeLessThan(0.4);
    expect(light(0).k).toBe(1);
  });
  it('people and enemies stay readable in every place at every hour', () => {
    const spots: Array<[MoodId, number, number, number]> = [['skyfall', 0, 0, 0], ['sakura', -60, 0, -500], ['hearth', 670, 0, 195], ['beach', -38, 0, 840], ['aurora', 760, 0, -640], ['cloudsea', 0, 60, 0]];
    for (const [id, x, y, z] of spots) for (let h = 0; h < 24; h += 0.25) {
      const m = new MoodState();
      m.hour = m.held = h;
      m.update(0, 0, x, y, z, 'valley', true);
      expect(m.id).toBe(id);
      // Shade and light together, as luminance.
      const lum = (at: number): number => MOOD[at] * 0.21 + MOOD[at + 1] * 0.72 + MOOD[at + 2] * 0.07;
      expect(lum(0) + lum(4), `${id} at ${h}`).toBeGreaterThan(0.1);
      // What faces the light is never darker than what doesn't.
      expect(lum(0), `${id} at ${h}`).toBeGreaterThan(lum(4));
    }
  });
  it('the Training Grounds know no night', () => {
    const m = new MoodState();
    m.hour = m.held = 0;
    m.update(0, 0, 0, 0, 0, 'training', true);
    expect(m.sunDir.y).toBeCloseTo(MOODS.grounds.sunDir[1] / Math.hypot(...MOODS.grounds.sunDir), 4);
    expect(m.night).toBe(0);
  });
  it('a held hour is walked to, forward', () => {
    const m = new MoodState();
    m.held = 22.5;
    m.update(1, 0, 0, 0, 0, 'valley');
    expect(m.hour).toBeCloseTo(12.5, 5);
    for (let i = 0; i < 6; i++) m.update(1, i, 0, 0, 0, 'valley');
    expect(m.hour).toBe(22.5);
  });
});
