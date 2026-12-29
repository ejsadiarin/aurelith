import * as THREE from 'three';

/**
 * #245: which body is under the cursor. Three's own raycast poses every triangle of a skinned mesh on the processor:
 * 20 to 90 ms each time the cursor crosses an enemy, up to thirty times a second. Here the ray meets one box per bone,
 * worked out once per geometry from the vertices that follow that bone most; the boxes move with the pose.
 */
interface BoneBox {
  bone: number;
  box: THREE.Box3;
}

const _known = new WeakMap<THREE.BufferGeometry, BoneBox[]>();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _ray = new THREE.Ray();
const _meets: THREE.Intersection[] = [];

/** The boxes of a skinned mesh, each in the space of its bone. */
export function boneBoxes(mesh: THREE.SkinnedMesh): BoneBox[] {
  const { geometry, skeleton, bindMatrix } = mesh;
  let boxes = _known.get(geometry);
  if (boxes) return boxes;
  const position = geometry.getAttribute('position');
  const index = geometry.getAttribute('skinIndex');
  const weight = geometry.getAttribute('skinWeight');
  const byBone = new Map<number, BoneBox>();
  const toBone = skeleton.boneInverses.map((inverse) => new THREE.Matrix4().multiplyMatrices(inverse, bindMatrix));
  for (let i = 0; i < position.count; i++) {
    let bone = 0;
    let most = -1;
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(i, k);
      if (w > most) {
        most = w;
        bone = index.getComponent(i, k);
      }
    }
    let entry = byBone.get(bone);
    if (!entry) byBone.set(bone, (entry = { bone, box: new THREE.Box3() }));
    entry.box.expandByPoint(_v.fromBufferAttribute(position, i).applyMatrix4(toBone[bone]));
  }
  boxes = [...byBone.values()];
  _known.set(geometry, boxes);
  return boxes;
}

function skinnedDistance(mesh: THREE.SkinnedMesh, ray: THREE.Ray): number {
  let nearest = Infinity;
  for (const { bone, box } of boneBoxes(mesh)) {
    const { matrixWorld } = mesh.skeleton.bones[bone];
    if (Math.abs(matrixWorld.determinant()) < 1e-12) continue;
    _ray.copy(ray).applyMatrix4(_m.copy(matrixWorld).invert());
    if (_ray.intersectBox(box, _v)) nearest = Math.min(nearest, _v.applyMatrix4(matrixWorld).distanceTo(ray.origin));
  }
  return nearest;
}

/** Metres along the ray to the first part of the body under `root`; Infinity when it goes past. */
export function pickBody(root: THREE.Object3D, raycaster: THREE.Raycaster): number {
  let nearest = Infinity;
  root.traverse((object) => {
    if (!object.layers.test(raycaster.layers)) return;
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) {
      nearest = Math.min(nearest, skinnedDistance(object as THREE.SkinnedMesh, raycaster.ray));
      return;
    }
    _meets.length = 0;
    object.raycast(raycaster, _meets);
    for (const meet of _meets) nearest = Math.min(nearest, meet.distance);
  });
  return nearest;
}
