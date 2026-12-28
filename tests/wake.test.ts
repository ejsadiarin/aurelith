import { describe, expect, it } from 'vitest';
import { Wake, WAKE_CELL, WAKE_SIZE } from '../src/world/Wake';

const DT = 1 / 60;

describe('grass gives way to who walks through it (#238)', () => {
  it('leans aside of a body and along with one that runs', () => {
    const w = new Wake();
    for (let t = 0; t < 30; t++) {
      w.push(0, t * 6 * DT, 0, 6, 0.8);
      w.update(DT);
    }
    const z = 29 * 6 * DT;
    expect(w.at(0.45, z).x).toBeGreaterThan(0.15);
    expect(w.at(-0.45, z).x).toBeLessThan(-0.15);
    expect(w.at(0.1, z + 0.3).z).toBeGreaterThan(0.3);
  });

  it('swings back past upright and comes to rest', () => {
    const w = new Wake();
    for (let t = 0; t < 20; t++) {
      w.push(0, 0, 0, 0, 0.8);
      w.update(DT);
    }
    expect(w.at(0.45, 0).x).toBeGreaterThan(0.2);
    let least = 1;
    for (let t = 0; t < 240; t++) {
      w.update(DT);
      least = Math.min(least, w.at(0.45, 0).x);
    }
    expect(least).toBeLessThan(-0.01);
    expect(w.at(0.45, 0).x).toBe(0);
    expect(w.update(DT)).toBe(false);
  });

  it('forgets what is out of its square, so nothing shows up on the other side', () => {
    const w = new Wake();
    w.push(0, 0, 3, 0, 1);
    w.update(DT);
    w.centre(WAKE_SIZE * WAKE_CELL, 0);
    expect(w.at(WAKE_SIZE * WAKE_CELL + 0.4, 0)).toEqual({ x: 0, z: 0 });
  });
});
