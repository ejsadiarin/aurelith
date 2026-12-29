import { describe, expect, it } from 'vitest';
import type { MoodId } from '../src/world/anime/moods';
import { BUILDS, DRIES, fallsAt, FIRST_DRY, showerIn, SLOT, wantedAt, Weather } from '../src/world/weather';

const run = (w: Weather, seconds: number, allowed = true, dt = 0.1): void => {
  for (let i = 0; i < Math.round(seconds / dt); i++) w.step(dt, allowed);
};

describe('weather (#139)', () => {
  it('is dry most of the time, with showers of a few minutes that stay inside their slot', () => {
    let wet = 0;
    for (let seed = 1; seed <= 20; seed++) {
      expect(showerIn(seed, 0)!.from).toBeGreaterThanOrEqual(FIRST_DRY);
      for (let slot = 0; slot < 100; slot++) {
        const s = showerIn(seed, slot);
        if (!s) continue;
        wet += s.until - s.from;
        expect(s.until - s.from).toBeGreaterThanOrEqual(150);
        expect(s.until - s.from).toBeLessThanOrEqual(300);
        expect(s.from).toBeGreaterThan(slot * SLOT);
        expect(s.until + BUILDS).toBeLessThanOrEqual((slot + 1) * SLOT + 1e-6);
      }
    }
    const share = wet / (20 * 100 * SLOT);
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.3);
  });

  it('is the same for the same seed, another for another', () => {
    expect(showerIn(7, 3)).toEqual(showerIn(7, 3));
    expect(showerIn(7, 0)).not.toEqual(showerIn(8, 0));
  });

  it('builds up over 20 to 40 s, fades as slowly, and dries slowly afterwards', () => {
    const w = new Weather(5);
    const s = showerIn(5, 0)!;
    run(w, s.from - 1);
    expect(w.amount).toBe(0);
    expect(w.wet).toBe(0);
    run(w, 6);
    expect(w.amount).toBeGreaterThan(0);
    expect(w.amount).toBeLessThan(0.2);
    run(w, 60);
    expect(wantedAt(5, w.clock)).toBeCloseTo(s.strength);
    expect(w.amount).toBeGreaterThan(0.5);
    expect(w.wet).toBe(1);
    run(w, s.until - w.clock + 5);
    expect(w.amount).toBeGreaterThan(0.2);
    run(w, BUILDS);
    expect(w.amount).toBe(0);
    expect(w.wet).toBeGreaterThan(0.8);
    w.hold = 'dry'; // the next slot may have a shower of its own
    run(w, DRIES);
    expect(w.wet).toBe(0);
  });

  it('gives way to a boss within seconds and waits for it', () => {
    const w = new Weather(5);
    w.hold = 'rain';
    run(w, 40);
    expect(w.amount).toBeGreaterThan(0.8);
    run(w, 4, false);
    expect(w.amount).toBe(0);
    const clock = w.clock;
    run(w, 10, false);
    expect(w.clock).toBe(clock);
  });

  it('obeys the setting, whatever the frame rate', () => {
    const dry = new Weather(5);
    dry.hold = 'dry';
    run(dry, SLOT);
    expect(dry.amount).toBe(0);
    const [slow, fast] = [new Weather(5), new Weather(5)];
    slow.hold = fast.hold = 'rain';
    run(slow, 15, true, 1 / 20);
    run(fast, 15, true, 1 / 200);
    expect(slow.amount).toBeCloseTo(fast.amount, 2);
  });

  it('falls neither on the snow nor above the clouds nor on the Training Grounds', () => {
    const only = (id: MoodId): Record<MoodId, number> => ({ skyfall: 0, beach: 0, sakura: 0, hearth: 0, glowcap: 0, aurora: 0, cloudsea: 0, grounds: 0, coast: 0, [id]: 1 });
    for (const id of ['aurora', 'cloudsea', 'grounds'] as const) expect(fallsAt('rain', only(id))).toBe(0);
    for (const id of ['hearth', 'skyfall', 'coast', 'sakura'] as const) expect(fallsAt('rain', only(id))).toBe(1);
  });
});
