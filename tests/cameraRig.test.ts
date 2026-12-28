import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CAMERA, boomOffset, clampPitch, collideBoom, farness, wantedDistance, wheelNotches, zoomDistance, lockedDistance } from '../src/core/cameraRig';

const deg = (r: number): number => (r * 180) / Math.PI;

describe('camera rig (#68)', () => {
  it('pitches from about -20° to 80°', () => {
    expect(deg(clampPitch(-9))).toBeCloseTo(-20);
    expect(deg(clampPitch(9))).toBeCloseTo(80);
    expect(clampPitch(0.3)).toBe(0.3);
  });

  it('zooms by ratios between the face and 16 m, finer close up', () => {
    expect(zoomDistance(9.8, 100)).toBe(16);
    expect(zoomDistance(9.8, -100)).toBe(0.9);
    const nearStep = zoomDistance(1.5, 1) - 1.5;
    const farStep = zoomDistance(10, 1) - 10;
    expect(farStep).toBeGreaterThan(nearStep * 5);
    expect(zoomDistance(zoomDistance(5, 1), -1)).toBeCloseTo(5);
  });

  it('reads wheel notches in every delta mode, and trackpads as fractions', () => {
    expect(wheelNotches(100)).toBe(1);
    expect(wheelNotches(-3, 1)).toBe(-1);
    expect(wheelNotches(8)).toBeCloseTo(0.08);
    expect(wheelNotches(5000)).toBe(3);
  });

  it('is the face view at the closest zoom and the follow camera far out', () => {
    expect(farness(0.9)).toBe(0);
    expect(farness(4)).toBe(1);
    expect(farness(9.8)).toBe(1);
    expect(farness(2)).toBeGreaterThan(0);
    expect(farness(2)).toBeLessThan(farness(3));
  });

  it('eases a close-up back only while fighting', () => {
    expect(wantedDistance(0.9, false)).toBe(0.9);
    expect(wantedDistance(0.9, true)).toBe(CAMERA.usableDistance);
    expect(wantedDistance(3, true)).toBe(3);
  });

  it('puts the boom behind the yaw, above for positive pitch and below for negative', () => {
    const out = new THREE.Vector3();
    expect(boomOffset(0, 0, 4, out).toArray()).toEqual([0, 0, 4]);
    expect(boomOffset(0, clampPitch(-1), 4, out).y).toBeLessThan(0);
    expect(boomOffset(Math.PI / 2, 0.5, 4, out).x).toBeGreaterThan(3);
    expect(boomOffset(1, 1, 7, out).length()).toBeCloseTo(7);
  });

  it('pulls in at once and slides back out gently', () => {
    const blocked = collideBoom(0, 10, 0.3, 1 / 60);
    expect(blocked).toBeCloseTo(7);
    const later = collideBoom(blocked, 10, 1, 1 / 60);
    expect(later).toBeGreaterThan(6);
    expect(later).toBeLessThan(7);
    let taken = blocked;
    for (let i = 0; i < 120; i++) taken = collideBoom(taken, 10, 1, 1 / 60);
    expect(taken).toBeLessThan(0.01);
    // Never closer to the pivot than the minimum, and zooming is not slowed.
    expect(10 - collideBoom(0, 10, 0, 1 / 60)).toBeCloseTo(CAMERA.minBoom);
    expect(collideBoom(0, 16, 1, 1 / 60)).toBe(0);
  });
});

describe('#229 locked on, the game chooses the distance', () => {
  it('goes back as they part, never past its bounds', () => {
    let last = 0;
    for (let d = 0; d < 40; d += 1) {
      const back = lockedDistance(d);
      expect(back).toBeGreaterThanOrEqual(last);
      expect(back).toBeLessThanOrEqual(CAMERA.locked.most);
      last = back;
    }
    expect(lockedDistance(0)).toBe(CAMERA.locked.least);
    expect(last).toBe(CAMERA.locked.most);
  });
});
