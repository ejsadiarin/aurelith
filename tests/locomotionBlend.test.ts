import { describe, expect, it } from 'vitest';
import {
  advanceGaitPhase,
  backwardFooting,
  contactPhase,
  DIRECTION_VECTORS,
  directionWeights,
  GAIT_DIRECTIONS,
  gaitWeights,
  measureNativeSpeed,
  strideLength,
  type GaitClip,
  type GaitWeights,
} from '../src/visuals/hero/locomotionBlend';

const clips: GaitClip[] = [
  { id: 'walk', anchor: 1.6, duration: 1.333, nativeSpeed: 1.0 },
  { id: 'jog', anchor: 5.2, duration: 0.933, nativeSpeed: 6.0 },
  { id: 'sprint', anchor: 8.0, duration: 0.667, nativeSpeed: 9.2 },
];

const fresh = (): GaitWeights => ({ idle: 0, walk: 0, jog: 0, sprint: 0 });
const sum = (w: GaitWeights): number => w.idle + w.walk + w.jog + w.sprint;

describe('gait blend space (#10)', () => {
  it('weights always sum to 1 and are never negative', () => {
    for (let s = 0; s <= 12; s += 0.25) {
      const w = gaitWeights(s, clips, fresh());
      expect(sum(w)).toBeCloseTo(1, 6);
      for (const v of Object.values(w)) expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('hits each anchor with full weight', () => {
    expect(gaitWeights(0, clips, fresh()).idle).toBe(1);
    expect(gaitWeights(1.6, clips, fresh()).walk).toBeCloseTo(1);
    expect(gaitWeights(5.2, clips, fresh()).jog).toBeCloseTo(1);
    expect(gaitWeights(8, clips, fresh()).sprint).toBeCloseTo(1);
    expect(gaitWeights(11, clips, fresh()).sprint).toBeCloseTo(1);
  });

  it('blends neighbours linearly between anchors', () => {
    const w = gaitWeights(6.6, clips, fresh());
    expect(w.jog).toBeCloseTo(0.5);
    expect(w.sprint).toBeCloseTo(0.5);
  });

  it('advances the phase by ground speed over stride, so feet plant', () => {
    const w = gaitWeights(5.2, clips, fresh());
    const jog = clips[1];
    // One second at the jog anchor covers 5.2 m = 5.2 / stride cycles.
    let phase = 0;
    let cycles = 0;
    for (let i = 0; i < 60; i++) {
      const next = advanceGaitPhase(phase, 5.2, 1 / 60, w, clips);
      if (next < phase) cycles += 1;
      phase = next;
    }
    expect(cycles + phase).toBeCloseTo(5.2 / strideLength(jog), 3);
  });

  it('keeps a minimum cadence at a shuffle', () => {
    const w = gaitWeights(0.5, clips, fresh());
    const next = advanceGaitPhase(0, 0.01, 1, w, clips);
    expect(next).toBeGreaterThan(0.2);
  });

  it('measures native speed from the planted foot', () => {
    // A foot planted for half the cycle sliding back at 3 m/s, then swinging up.
    const n = 40;
    const dt = 0.02;
    const y = new Float32Array(n);
    const z = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (i < n / 2) {
        y[i] = 0;
        z[i] = 0.3 - 3 * dt * i;
      } else {
        y[i] = 0.2;
        z[i] = -0.3 + 0.6 * ((i - n / 2) / (n / 2));
      }
    }
    expect(measureNativeSpeed([{ y, z }], dt)).toBeCloseTo(3, 3);
  });
});

describe('directional blend (#48, #76)', () => {
  const deg = Math.PI / 180;
  const weights = (angle: number, backward: boolean): number[] => {
    const out = new Float32Array(GAIT_DIRECTIONS.length);
    directionWeights(angle * deg, backward, out);
    return [...out];
  };

  it('gives each direction its own clip, a strafe one per footing', () => {
    const nodes: Array<[string, number, boolean]> = [
      ['F', 0, false], ['FL', 45, false], ['L', 90, false], ['FR', -45, false], ['R', -90, false],
      ['B', 180, true], ['BL', 135, true], ['LB', 90, true], ['BR', -135, true], ['RB', -90, true],
    ];
    for (const [id, angle, backward] of nodes) {
      const i = GAIT_DIRECTIONS.indexOf(id as (typeof GAIT_DIRECTIONS)[number]);
      expect(weights(angle, backward)[i], id).toBeCloseTo(1, 5);
      expect(DIRECTION_VECTORS[i][0]).toBeCloseTo(Math.sin(angle * deg), 5);
      expect(DIRECTION_VECTORS[i][1]).toBeCloseTo(Math.cos(angle * deg), 5);
    }
  });

  it('sums to 1 and never jumps within a footing', () => {
    for (const backward of [false, true]) {
      let last: number[] | null = null;
      for (let a = -110; a <= 110; a += 0.5) {
        const angle = backward ? ((a + 180 + 180) % 360) - 180 : a;
        const w = weights(angle, backward);
        expect(w.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 5);
        if (last) w.forEach((v, i) => expect(Math.abs(v - last![i])).toBeLessThan(0.02));
        last = w;
      }
    }
  });

  it('keeps its footing around the side and says how far the hips must make up', () => {
    expect(backwardFooting(100 * deg, false)).toBe(false);
    expect(backwardFooting(115 * deg, false)).toBe(true);
    expect(backwardFooting(80 * deg, true)).toBe(true);
    expect(backwardFooting(-60 * deg, true)).toBe(false);
    const out = new Float32Array(GAIT_DIRECTIONS.length);
    expect(directionWeights(105 * deg, false, out)).toBeCloseTo(15 * deg, 5);
    expect(directionWeights(-105 * deg, false, out)).toBeCloseTo(-15 * deg, 5);
    expect(directionWeights(75 * deg, true, out)).toBeCloseTo(-15 * deg, 5);
    expect(directionWeights(30 * deg, false, out)).toBe(0);
  });

  it('finds where a foot lands', () => {
    // Lifted for the first 40 %, planted for the rest.
    const y = Float32Array.from({ length: 50 }, (_, i) => (i < 20 ? 0.2 : 0.01));
    expect(contactPhase(y)).toBeCloseTo(0.4, 5);
  });
});
