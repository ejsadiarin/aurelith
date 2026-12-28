import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PoseInertia, quintic } from '../src/visuals/anim/Inertia';
import { smoothTracks } from '../src/visuals/anim/smoothTracks';
import { spring, stepSpring } from '../src/visuals/anim/springs';

const quat = (deg: number): Float32Array => {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (deg * Math.PI) / 180);
  return Float32Array.from([q.x, q.y, q.z, q.w]);
};
const degrees = (q: ArrayLike<number>): number => (2 * Math.atan2(q[0], q[3]) * 180) / Math.PI;

/** A joint swinging at `rate`°/s whose target jumps to a still pose at t = 0.2 s. */
function handOver(hz: number, rate: number, target: number, seconds: number, switchTime = 0.2): number[] {
  const inertia = new PoseInertia(1);
  const dt = 1 / hz;
  const hips = new Float32Array(3);
  const out: number[] = [];
  const still = quat(target);
  const switchAt = Math.round(switchTime * hz);
  for (let i = 0; i < Math.round(0.8 * hz); i++) {
    const q = i < switchAt ? quat(rate * i * dt) : quat(target);
    if (i === switchAt) inertia.blendJoint(0, seconds, still, still, dt);
    inertia.apply(q, hips, dt);
    out.push(degrees(q));
  }
  return out;
}

describe('inertial blending (#76)', () => {
  it('the offset curve starts at the given value and speed and ends at rest', () => {
    const T = 0.2;
    const h = 1e-4;
    expect(quintic(2, -3, 10, T, 0)).toBeCloseTo(2, 6);
    expect((quintic(2, -3, 10, T, h) - 2) / h).toBeCloseTo(-3, 1);
    expect(quintic(2, -3, 10, T, T - h)).toBeCloseTo(0, 6);
    expect(quintic(2, -3, 10, T, T + 1)).toBe(0);
  });

  it('carries the swing into the new target without a jump in speed', () => {
    const hz = 240;
    const rate = 300;
    const angles = handOver(hz, rate, 0, 0.25);
    const at = Math.round(0.2 * hz);
    const speed = (i: number): number => (angles[i] - angles[i - 1]) * hz;
    // Still moving the old way right after the switch, then home.
    expect(speed(at)).toBeGreaterThan(rate * 0.75);
    for (let i = 2; i < angles.length; i++) expect(Math.abs(speed(i) - speed(i - 1))).toBeLessThan(140);
    expect(Math.abs(angles[angles.length - 1])).toBeLessThan(0.01);
  });

  it('looks the same at 30, 60 and 144 Hz', () => {
    for (const hz of [30, 60, 144]) {
      const coarse = handOver(hz, 240, 30, 0.3);
      // A blend picks up from the last frame shown, one step before the switch.
      const fine = handOver(1440, 240, 30, 0.3, 0.2 - 1 / hz + 1 / 1440);
      for (let i = Math.round(0.2 * hz); i < coarse.length; i++) {
        expect(Math.abs(coarse[i] - fine[Math.min(fine.length - 1, Math.round((i / hz) * 1440))]), `${hz} Hz, frame ${i}`).toBeLessThan(1);
      }
    }
  });

  it('a swing tapped on and off never flies further than the swing itself (#235)', () => {
    const dt = 1 / 60;
    const inertia = new PoseInertia(1);
    const hips = new Float32Array(3);
    // A leg's stride, 40° either way, begun for 7 frames and called back to standing for 5, again and again.
    const stride = (t: number): Float32Array => quat(40 * Math.cos(2 * Math.PI * 2.5 * t));
    let far = 0;
    for (let i = 0; i < 300; i++) {
      const k = i % 12;
      const target = k < 7 ? stride(k * dt) : quat(0);
      if (i > 0 && k === 0) inertia.blendJoint(0, 0.3, stride(-dt), target, dt);
      if (k === 7) inertia.blendJoint(0, 0.3, quat(0), target, dt);
      inertia.apply(target, hips, dt);
      far = Math.max(far, Math.abs(degrees(target)));
    }
    expect(far).toBeLessThan(46);
  });

  it('shows the first pose as is and forgets on reset', () => {
    const inertia = new PoseInertia(1);
    const q = quat(40);
    inertia.blendJoint(0, 0.3, quat(0), quat(0), 1 / 60);
    inertia.apply(q, new Float32Array(3), 1 / 60);
    expect(degrees(q)).toBeCloseTo(40, 3);
    inertia.reset();
    expect(inertia.ready).toBe(false);
  });
});

describe('exact springs (#76)', () => {
  it('step size does not change where they go', () => {
    for (const damping of [0.4, 0.7, 1]) {
      const a = spring();
      const b = spring();
      stepSpring(a, 1, 3, damping, 0.3);
      for (let i = 0; i < 90; i++) stepSpring(b, 1, 3, damping, 0.3 / 90);
      expect(a.x).toBeCloseTo(b.x, 5);
      expect(a.v).toBeCloseTo(b.v, 4);
    }
  });

  it('settles on the target, overshooting only when underdamped', () => {
    const peak = (damping: number): number => {
      const s = spring();
      let max = 0;
      for (let i = 0; i < 240; i++) max = Math.max(max, stepSpring(s, 1, 3, damping, 1 / 60));
      expect(s.x).toBeCloseTo(1, 2);
      return max;
    };
    expect(peak(1)).toBeLessThanOrEqual(1.0001);
    expect(peak(0.5)).toBeGreaterThan(1.1);
  });
});

describe('smooth clip sampling (#76)', () => {
  const keys = 9;
  const angle = (t: number): number => 40 * Math.sin(t * Math.PI * 2);
  const clip = (): THREE.AnimationClip => {
    const times = Array.from({ length: keys }, (_, i) => i / (keys - 1));
    const values = times.flatMap((t) => [...quat(angle(t))]);
    return new THREE.AnimationClip('Test_Loop', 1, [new THREE.QuaternionKeyframeTrack('a.quaternion', times, values)]);
  };
  const sampleAt = (source: THREE.AnimationClip): ((t: number) => number) => {
    const track = source.tracks[0] as unknown as { createInterpolant: (r?: Float32Array) => THREE.Interpolant };
    const interpolant = track.createInterpolant(new Float32Array(4));
    return (t) => degrees(interpolant.evaluate(t) as unknown as number[]);
  };

  it('passes through the keys and follows the curve between them', () => {
    const at = sampleAt(smoothTracks(clip(), true));
    const linear = sampleAt(clip());
    let cubicError = 0;
    let linearError = 0;
    for (let i = 0; i < 200; i++) {
      const t = i / 200;
      cubicError = Math.max(cubicError, Math.abs(at(t) - angle(t)));
      linearError = Math.max(linearError, Math.abs(linear(t) - angle(t)));
    }
    for (let i = 0; i < keys - 1; i++) expect(at(i / (keys - 1))).toBeCloseTo(angle(i / (keys - 1)), 3);
    expect(cubicError).toBeLessThan(linearError * 0.45);
  });

  it('is smooth across the loop seam', () => {
    const at = sampleAt(smoothTracks(clip(), true));
    const h = 1e-3;
    const before = (at(1 - h) - at(1 - 2 * h)) / h;
    const after = (at(2 * h) - at(h)) / h;
    expect(Math.abs(before - after)).toBeLessThan(6);
  });
});
