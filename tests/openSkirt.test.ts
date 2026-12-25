import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OpenSkirt } from '../src/visuals/vrm/OpenSkirt';

/** Hips, two thighs and a ring of 14 fans, front at −z, her left at −x. */
function wearer() {
  const scene = new THREE.Group();
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };
  const hips = bone('pelvis', scene, 0, 1, 0);
  const left = bone('thigh_l', hips, -0.08, 0, 0);
  const right = bone('thigh_r', hips, 0.08, 0, 0);
  const full = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.72;
  const fans = Array.from({ length: 14 }, (_, i) => {
    const a = 0.6 + (i / 13) * (Math.PI * 2 - 0.1);
    return bone(`J_Sec_Fan${i}_0`, hips, -0.17 * full(Math.sin(a)), -0.2, -0.11 * full(Math.cos(a)));
  });
  scene.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  scene.add(mesh);
  mesh.bind(new THREE.Skeleton([hips, left, right, ...fans]), new THREE.Matrix4());
  return { scene, left, right, fans, rest: fans.map((f) => f.position.clone()), skirt: OpenSkirt.of(scene, left, right)! };
}

describe('OpenSkirt', () => {
  it('leaves the cloth where it was built while she stands', () => {
    const { skirt, fans, rest } = wearer();
    for (let i = 0; i < 30; i++) skirt.update(1 / 60, 0);
    fans.forEach((f, i) => expect(f.position.distanceTo(rest[i])).toBeLessThan(1e-4));
  });

  it('goes with a raised thigh at a walk', () => {
    const { skirt, scene, left, fans, rest } = wearer();
    left.rotation.x = 0.9;
    scene.updateMatrixWorld(true);
    skirt.update(1 / 60, 1.5);
    const outer = rest.reduce((best, p, i) => (p.x < rest[best].x ? i : best), 0);
    expect(fans[outer].position.distanceTo(rest[outer])).toBeGreaterThan(0.1);
  });

  it('frees the front at a run and closes again', () => {
    const { skirt, fans, rest } = wearer();
    for (let i = 0; i < 90; i++) skirt.update(1 / 60, 6);
    expect(skirt.amount).toBeGreaterThan(0.99);
    // Nothing hangs before either thigh.
    for (const f of fans) expect(f.position.z < -0.09 && Math.abs(f.position.x) < 0.12).toBe(false);
    for (let i = 0; i < 240; i++) skirt.update(1 / 60, 0);
    fans.forEach((f, i) => expect(f.position.distanceTo(rest[i])).toBeLessThan(1e-3));
  });

  it('is not there for clothes without such a ring', () => {
    expect(OpenSkirt.of(new THREE.Group(), new THREE.Bone(), new THREE.Bone())).toBeNull();
  });
});
