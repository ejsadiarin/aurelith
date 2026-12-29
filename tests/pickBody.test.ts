import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { boneBoxes, pickBody } from '../src/game/pickBody';

/** A post 2 m high on two bones: the lower half follows the first, the upper half the second. */
function post(): { root: THREE.Group; upper: THREE.Bone; mesh: THREE.SkinnedMesh } {
  const geometry = new THREE.BoxGeometry(0.4, 2, 0.4, 1, 8, 1).translate(0, 1, 0);
  const { count } = geometry.getAttribute('position');
  const index: number[] = [];
  const weight: number[] = [];
  for (let i = 0; i < count; i++) {
    index.push(0, 1, 0, 0);
    const up = geometry.getAttribute('position').getY(i) > 1 ? 1 : 0;
    weight.push(1 - up, up, 0, 0);
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  const lower = new THREE.Bone();
  const upper = new THREE.Bone();
  upper.position.y = 1;
  lower.add(upper);
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  mesh.add(lower);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([lower, upper]));
  const root = new THREE.Group();
  root.add(mesh);
  return { root, upper, mesh };
}

const look = (x: number, y: number): THREE.Raycaster => new THREE.Raycaster(new THREE.Vector3(x, y, 10), new THREE.Vector3(0, 0, -1));

describe('the body under the cursor (#245)', () => {
  it('is met where it stands, and missed beside it', () => {
    const { root } = post();
    root.position.x = 3;
    root.updateMatrixWorld(true);
    expect(pickBody(root, look(3, 1.5))).toBeCloseTo(9.8);
    expect(pickBody(root, look(0, 1.5))).toBe(Infinity);
    expect(pickBody(root, look(3, 2.5))).toBe(Infinity);
  });

  it('follows the pose', () => {
    const { root, upper } = post();
    upper.rotation.z = -Math.PI / 2;
    root.updateMatrixWorld(true);
    expect(pickBody(root, look(0.8, 1))).toBeCloseTo(9.8);
    expect(pickBody(root, look(0, 1.7))).toBe(Infinity);
  });

  it('agrees with three on a bent body', () => {
    const { root, upper } = post();
    upper.rotation.z = 0.6;
    root.updateMatrixWorld(true);
    for (const [x, y] of [[0, 0.5], [0, 0.9], [-0.4, 1.7], [0.6, 1.7], [-0.9, 0.4]]) {
      expect(pickBody(root, look(x, y)) < Infinity).toBe(look(x, y).intersectObject(root, true).length > 0);
    }
  });

  it('takes what it carries, and works the boxes out once', () => {
    const { root, mesh, upper } = post();
    const held = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 2));
    held.position.x = 1.5;
    upper.add(held);
    root.updateMatrixWorld(true);
    expect(pickBody(root, look(1.5, 1))).toBeCloseTo(9);
    expect(boneBoxes(mesh)).toBe(boneBoxes(mesh));
  });
});
