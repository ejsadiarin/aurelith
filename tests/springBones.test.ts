import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SpringBones } from '../src/visuals/anim/SpringBones';

/** A root bone (fixed) with a 3-joint hanging chain, 0.1 m segments. */
function chain(): { root: THREE.Group; bones: THREE.Bone[] } {
  const root = new THREE.Group();
  const bones: THREE.Bone[] = [];
  let parent: THREE.Object3D = root;
  for (let i = 0; i < 4; i++) {
    const bone = new THREE.Bone();
    bone.position.set(0, i === 0 ? 1.5 : -0.1, 0);
    parent.add(bone);
    bones.push(bone);
    parent = bone;
  }
  root.updateMatrixWorld(true);
  return { root, bones };
}

const settings = { stiffness: 0.5, drag: 0.3, gravity: 0.8, hitRadius: 0.02 };

function tipWorld(bones: THREE.Bone[]): THREE.Vector3 {
  return bones[bones.length - 1].localToWorld(new THREE.Vector3(0, -0.1, 0));
}

describe('SpringBones (#13)', () => {
  it('keeps every segment at bone length and stays finite under huge dt spikes', () => {
    const { root, bones } = chain();
    const springs = new SpringBones();
    springs.addChain(bones, settings, 0.1);
    for (let i = 0; i < 200; i++) {
      root.position.x = Math.sin(i * 0.3) * 0.5;
      root.updateMatrixWorld(true);
      springs.update(i % 17 === 0 ? 0.5 : 1 / 60);
    }
    const head = bones[1].getWorldPosition(new THREE.Vector3());
    const tip = tipWorld(bones);
    expect(Number.isFinite(tip.x + tip.y + tip.z)).toBe(true);
    expect(head.distanceTo(bones[2].getWorldPosition(new THREE.Vector3()))).toBeCloseTo(0.1, 3);
  });

  it('lags behind when the body accelerates (secondary motion)', () => {
    const { root, bones } = chain();
    const springs = new SpringBones();
    springs.addChain(bones, settings, 0.1);
    for (let i = 0; i < 12; i++) {
      root.position.x += 0.05;
      root.updateMatrixWorld(true);
      springs.update(1 / 60);
    }
    // Moving +x, the hanging tip trails toward −x of its anchor.
    expect(tipWorld(bones).x).toBeLessThan(root.position.x - 0.02);
  });

  it('is framerate independent within tolerance (30 vs 144 fps)', () => {
    const run = (fps: number): THREE.Vector3 => {
      const { root, bones } = chain();
      const springs = new SpringBones();
      springs.addChain(bones, settings, 0.1);
      for (let i = 0; i < fps; i++) {
        root.position.x = (i / fps) * 2;
        root.updateMatrixWorld(true);
        springs.update(1 / fps);
      }
      return tipWorld(bones);
    };
    // The anchor itself moves in coarser steps at 30 fps; tails stay within 4 cm.
    expect(run(30).distanceTo(run(144))).toBeLessThan(0.04);
  });

  it('pushes tails out of colliders', () => {
    const { root, bones } = chain();
    const body = new THREE.Object3D();
    root.add(body);
    const springs = new SpringBones();
    springs.addChain(bones, { ...settings, gravity: 0 }, 0.1);
    // A sphere sitting right where the chain hangs.
    springs.addCollider({ bone: body, offset: new THREE.Vector3(0, 1.3, 0.02), radius: 0.08 });
    for (let i = 0; i < 120; i++) springs.update(1 / 60);
    const tip = tipWorld(bones);
    expect(tip.distanceTo(new THREE.Vector3(0, 1.3, 0.02))).toBeGreaterThan(0.08);
  });

  it('reset() after a teleport snaps the chain back without flinging it', () => {
    const { root, bones } = chain();
    const springs = new SpringBones();
    springs.addChain(bones, settings, 0.1);
    springs.update(1 / 60);
    root.position.set(40, 0, -25);
    root.updateMatrixWorld(true);
    springs.reset();
    for (let i = 0; i < 5; i++) springs.update(1 / 60);
    const anchor = bones[0].getWorldPosition(new THREE.Vector3());
    expect(tipWorld(bones).distanceTo(anchor)).toBeLessThan(0.45);
    expect(tipWorld(bones).y).toBeLessThan(anchor.y);
  });
});
