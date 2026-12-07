import { describe, expect, it } from 'vitest';
import {
  ZOLTRAAK_BEND_MAX,
  ZOLTRAAK_BEND_MIN,
  ZOLTRAAK_SPAM_WINDOW,
  beamPoint,
  rasenganLift,
  rasenganPoint,
  releasePoint,
  zoltraakBend,
  type PathPoint,
} from '../src/game/aimShapes';

/** #62: the flight paths the preview, the VFX and the hit test share. */
const p = (x: number, y: number, z: number): PathPoint => ({ x, y, z });

describe('zoltraakBend', () => {
  it('a lone tap and a charged shot fly straight', () => {
    expect(zoltraakBend(Infinity, false, 0.5, 1)).toBe(0);
    expect(zoltraakBend(ZOLTRAAK_SPAM_WINDOW + 0.01, false, 0.5, 1)).toBe(0);
    expect(zoltraakBend(0.1, true, 0.5, 1)).toBe(0);
  });

  it('a spammed tap bends 0.8–1.6 m to the given side', () => {
    expect(zoltraakBend(0.3, false, 0, 1)).toBeCloseTo(ZOLTRAAK_BEND_MIN, 6);
    expect(zoltraakBend(0.3, false, 1, -1)).toBeCloseTo(-ZOLTRAAK_BEND_MAX, 6);
    expect(zoltraakBend(ZOLTRAAK_SPAM_WINDOW, false, 0.5, 1)).toBeCloseTo(1.2, 6);
  });
});

describe('beamPoint', () => {
  const from = p(0, 1.5, 0);
  const to = p(0, 1, 20);

  it('starts on the hand and ends on the target whatever the bend', () => {
    for (const bend of [0, 1.2, -1.6]) {
      const a = beamPoint(from, to, bend, 0, p(0, 0, 0));
      const b = beamPoint(from, to, bend, 1, p(0, 0, 0));
      expect([a.x, a.y, a.z]).toEqual([0, 1.5, 0]);
      expect(b.x).toBeCloseTo(0, 9);
      expect(b.z).toBeCloseTo(20, 9);
    }
  });

  it('peaks `bend` metres to the left halfway, straight when 0', () => {
    // Travelling +z, left (−dz, dx) is −x.
    expect(beamPoint(from, to, 1.2, 0.5, p(0, 0, 0)).x).toBeCloseTo(-1.2, 9);
    expect(beamPoint(from, to, -1.2, 0.5, p(0, 0, 0)).x).toBeCloseTo(1.2, 9);
    expect(beamPoint(from, to, 0, 0.3, p(0, 0, 0)).x).toBe(0);
  });
});

describe('rasenganPoint', () => {
  it('leaves the hand, bows up a little and lands on the target', () => {
    const from = p(0, 1.6, 0);
    const to = p(0, 1.15, 15);
    const start = rasenganPoint(from, to, 0, p(0, 0, 0));
    const end = rasenganPoint(from, to, 1, p(0, 0, 0));
    expect([start.x, start.y, start.z]).toEqual([0, 1.6, 0]);
    expect(end.y).toBeCloseTo(1.15, 9);
    expect(end.z).toBeCloseTo(15, 9);
    // Eased: half the time covers three quarters of the way.
    const mid = rasenganPoint(from, to, 0.5, p(0, 0, 0));
    expect(mid.z).toBeCloseTo(11.25, 9);
    const straightY = 1.6 + (1.15 - 1.6) * 0.75;
    expect(mid.y - straightY).toBeCloseTo(rasenganLift(Math.hypot(15, 0.45)), 9);
  });

  it('follows the ground target down a slope', () => {
    const from = p(0, 11.6, 0);
    const to = p(10, 3.15, 0);
    let prev = Infinity;
    for (let i = 4; i <= 20; i++) {
      const q = rasenganPoint(from, to, i / 20, p(0, 0, 0));
      expect(q.y).toBeLessThan(prev);
      prev = q.y;
    }
  });
});

describe('releasePoint', () => {
  it('turns the hand offset with the body to the aim', () => {
    // Body faces +z with the hand 0.4 m to its +x side; the aim is along +x (yaw +90°).
    const out = releasePoint(0, 0, p(0.4, 1.5, 0.2), 0, 10, 0, p(0, 0, 0));
    // Turning +90° maps +z → +x and +x → −z.
    expect(out.x).toBeCloseTo(0.2, 9);
    expect(out.z).toBeCloseTo(-0.4, 9);
    expect(out.y).toBe(1.5);
  });

  it('keeps the hand when the aim is under the hero', () => {
    const out = releasePoint(5, 5, p(5.3, 1.4, 5.5), 1, 5, 5, p(0, 0, 0));
    expect(out.x).toBeCloseTo(5.3, 9);
    expect(out.z).toBeCloseTo(5.5, 9);
  });
});
