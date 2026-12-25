import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { OpenCoat } from '../src/visuals/vrm/OpenCoat';

/** Hips, two thighs and five bones round each hip, as elian.py builds them: front −z, his left −x. */
function body(flaps = true): { scene: THREE.Group; left: THREE.Bone; right: THREE.Bone; bones: Map<string, THREE.Bone> } {
  const scene = new THREE.Group();
  const hips = new THREE.Bone();
  hips.position.set(0, 1.1, 0);
  const bones = new Map<string, THREE.Bone>();
  const add = (name: string, x: number, y: number, z: number): THREE.Bone => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y - 1.1, z);
    hips.add(bone);
    bones.set(name, bone);
    return bone;
  };
  const [left, right] = [add('thigh_l', -0.09, 1.06, 0), add('thigh_r', 0.09, 1.06, 0)];
  if (flaps) {
    for (const [side, sign] of [['L', -1], ['R', 1]] as const) {
      for (let i = 0; i < 5; i += 1) {
        const a = THREE.MathUtils.degToRad(20 + i * 39);
        add(`J_Sec_Flap_${side}${i}_0`, sign * Math.sin(a) * 0.17, 1.12, -Math.cos(a) * 0.12);
      }
    }
  }
  scene.add(hips);
  scene.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.bind(new THREE.Skeleton([hips, ...bones.values()]), new THREE.Matrix4());
  scene.add(mesh);
  return { scene, left, right, bones };
}

describe('a split coat', () => {
  it('is nothing for whoever wears none', () => {
    const { scene, left, right } = body(false);
    expect(OpenCoat.of(scene, left, right)).toBeNull();
  });

  it('hangs as it was built while he stands', () => {
    const { scene, left, right, bones } = body();
    const rest = bones.get('J_Sec_Flap_L0_0')!.position.clone();
    const coat = OpenCoat.of(scene, left, right)!;
    for (let i = 0; i < 30; i += 1) coat.update(1 / 60);
    expect(bones.get('J_Sec_Flap_L0_0')!.position.distanceTo(rest)).toBeLessThan(1e-6);
  });

  it('gives way to a raised thigh on that side only, and comes back slowly', () => {
    const { scene, left, right, bones } = body();
    const [l, r] = [bones.get('J_Sec_Flap_L0_0')!, bones.get('J_Sec_Flap_R0_0')!];
    const [restL, restR] = [l.position.clone(), r.position.clone()];
    const coat = OpenCoat.of(scene, left, right)!;
    left.rotation.x = 1; // the knee comes forward, to −z
    scene.updateMatrixWorld(true);
    for (let i = 0; i < 30; i += 1) coat.update(1 / 60);
    expect(l.position.x).toBeLessThan(restL.x - 0.08);
    expect(l.position.z).toBeGreaterThan(-0.03);
    expect(r.position.distanceTo(restR)).toBeLessThan(1e-6);
    left.rotation.x = 0;
    scene.updateMatrixWorld(true);
    for (let i = 0; i < 12; i += 1) coat.update(1 / 60);
    expect(l.position.distanceTo(restL)).toBeGreaterThan(0.05);
    for (let i = 0; i < 300; i += 1) coat.update(1 / 60);
    expect(l.position.distanceTo(restL)).toBeLessThan(0.002);
  });
});
