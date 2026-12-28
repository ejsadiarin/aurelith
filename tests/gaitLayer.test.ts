import { describe, expect, it } from 'vitest';
import { ease, glance, LONG_RUN, runFor } from '../src/visuals/hero/GaitLayer';
import { portraitDrop } from '../src/core/cameraRig';
import { facing } from '../src/visuals/hero/FaceViewer';

describe('a long run (#238)', () => {
  it('settles in only after a while, and smoothly', () => {
    expect(ease(LONG_RUN.from - 0.1)).toBe(0);
    expect(ease(LONG_RUN.full)).toBe(1);
    for (let t = 0; t < 20; t += 1 / 60) expect(Math.abs(ease(t + 1 / 60) - ease(t))).toBeLessThan(0.01);
  });

  it('a corner does not start it anew, a rest does', () => {
    let held = 0;
    for (let i = 0; i < 60 * 30; i++) held = runFor(held, true, 1 / 60);
    for (let i = 0; i < 12; i++) held = runFor(held, false, 1 / 60);
    expect(ease(held)).toBeGreaterThan(0.9);
    for (let i = 0; i < 60 * 3; i++) held = runFor(held, false, 1 / 60);
    expect(held).toBe(0);
  });

  it('glances to one side, then to the other, without a jump, and mostly looks ahead', () => {
    let [left, right, ahead, n] = [0, 0, 0, 0];
    for (let t = 0; t < 60; t += 1 / 60) {
      const g = glance(t);
      if (g > 0.4) left++;
      if (g < -0.4) right++;
      if (g === 0) ahead++;
      n++;
      expect(Math.abs(glance(t + 1 / 60) - g)).toBeLessThan(0.04);
    }
    expect(left).toBeGreaterThan(20);
    expect(right).toBeGreaterThan(20);
    expect(ahead / n).toBeGreaterThan(0.6);
  });
});

describe('the face turned to a near viewer (#238)', () => {
  const at = (x: number, y: number, z: number): { yaw: number; pitch: number } => facing(x, y, z, { yaw: 0, pitch: 0 });

  it('looks up to one who looks down, aside to one beside, and not at all from afar or behind', () => {
    expect(at(0, 1, 1).pitch).toBeGreaterThan(0.4);
    expect(at(1, 0, 1).yaw).toBeGreaterThan(0.3);
    expect(at(-1, 0, 1).yaw).toBeLessThan(-0.3);
    expect(at(0, 3, 6)).toEqual({ yaw: 0, pitch: 0 });
    expect(Math.abs(at(0.1, 1, -1).pitch)).toBeLessThan(1e-9);
  });

  it('never turns the neck further than a neck goes', () => {
    for (let a = -Math.PI; a < Math.PI; a += 0.1) for (const y of [-2, 0, 1, 2.4]) {
      const f = at(Math.sin(a), y, Math.cos(a));
      expect(Math.abs(f.yaw)).toBeLessThanOrEqual(0.6001);
      expect(f.pitch).toBeLessThanOrEqual(0.6201);
    }
  });
});

describe('the close view from above (#238)', () => {
  it('lowers the frame only from above and near', () => {
    expect(portraitDrop(1.5, 0.8)).toBeGreaterThan(0.12);
    expect(portraitDrop(1.5, 0.256)).toBe(0);
    expect(portraitDrop(9.8, 0.8)).toBe(0);
  });
});
