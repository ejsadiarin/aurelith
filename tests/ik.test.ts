import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solveTwoBone } from '../src/visuals/characters/ProceduralKit';

describe('two-bone IK', () => {
  it('solves a reachable foot target without NaNs', () => {
    const thigh = new THREE.Object3D();
    const shin = new THREE.Object3D();
    const foot = new THREE.Object3D();
    thigh.add(shin);
    shin.add(foot);
    solveTwoBone(thigh, shin, foot, 0.82, 0.18, 0.02, 0.43, 0.4);
    for (const joint of [thigh, shin, foot]) {
      expect(Number.isFinite(joint.rotation.x)).toBe(true);
      expect(Number.isFinite(joint.rotation.y)).toBe(true);
      expect(Number.isFinite(joint.rotation.z)).toBe(true);
    }
    expect(shin.rotation.x).toBeGreaterThanOrEqual(0);
  });

  it('clamps an overextended target and respects the knee sign', () => {
    const thigh = new THREE.Object3D();
    const shin = new THREE.Object3D();
    solveTwoBone(thigh, shin, null, 0.82, 0.0, -5, 0.43, 0.4, 0, -1);
    expect(Number.isFinite(thigh.rotation.x)).toBe(true);
    expect(Number.isFinite(shin.rotation.x)).toBe(true);
    expect(shin.rotation.x).toBeLessThanOrEqual(0);
  });
});
