import { describe, expect, it } from 'vitest';
import {
  advanceGaitPhase,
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
