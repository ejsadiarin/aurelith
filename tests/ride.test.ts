import { describe, expect, it } from 'vitest';
import { horseGait, Ride, RIDE, type Reins } from '../src/game/ride';

const reins = (over: Partial<Reins> = {}): Reins => ({ dirX: 0, dirZ: 1, magnitude: 1, gallop: false, walk: false, grounded: true, grade: 0, ...over });
const run = (ride: Ride, r: Reins, seconds: number, dt = 1 / 60): void => {
  for (let t = 0; t < seconds; t += dt) {
    ride.seat(dt);
    ride.step(r, dt);
  }
};

describe('riding', () => {
  it('waits for the rider, then gathers speed up to its gait', () => {
    const ride = new Ride();
    ride.mount(0, 0);
    run(ride, reins(), RIDE.up * 0.7);
    expect(ride.speed).toBe(0);
    run(ride, reins(), 4);
    expect(ride.speed).toBeCloseTo(RIDE.canter, 1);
    run(ride, reins({ gallop: true }), 4);
    expect(ride.speed).toBeCloseTo(RIDE.gallop, 1);
    run(ride, reins({ magnitude: 0 }), 3);
    expect(ride.speed).toBe(0);
  });

  it('turns about without a jerk, slower at a gallop', () => {
    const time = (gallop: boolean): number => {
      const ride = new Ride();
      ride.mount(0, 0);
      run(ride, reins({ gallop }), 5);
      let t = 0;
      let last = ride.bend;
      while (Math.abs(ride.heading) < Math.PI - 0.15 && t < 6) {
        ride.step(reins({ gallop, dirX: 0.02, dirZ: -1 }), 1 / 60);
        expect(Math.abs(ride.bend - last)).toBeLessThan(0.6);
        last = ride.bend;
        t += 1 / 60;
      }
      return t;
    };
    expect(time(false)).toBeLessThan(2.2);
    expect(time(true)).toBeGreaterThan(time(false));
  });

  it('moves the same at 30 and 144 frames a second', () => {
    const go = (dt: number): Ride => {
      const ride = new Ride();
      ride.mount(0, 0);
      run(ride, reins({ dirX: 1, dirZ: 0.4 }), 3, dt);
      return ride;
    };
    expect(go(1 / 30).speed).toBeCloseTo(go(1 / 144).speed, 0);
    expect(go(1 / 30).heading).toBeCloseTo(go(1 / 144).heading, 1);
  });

  it('has a clip for every speed, faster with it', () => {
    let last = 0;
    for (const v of [7, 9, 12, 14.5]) {
      const g = horseGait(v);
      expect(g.clip).toBe('run');
      expect(g.pace).toBeGreaterThan(last);
      last = g.pace;
    }
    expect(horseGait(0).clip).toBe('idle');
    expect(horseGait(2).clip).toBe('walk');
    expect(horseGait(4).clip).toBe('trot');
  });
});
