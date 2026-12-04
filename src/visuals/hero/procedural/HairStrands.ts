/**
 * Hair strands (#13): the Quaternius hair is skinned rigidly to `Head`. This
 * adds strand chains under the head (fixed root at the scalp, swinging bones
 * below) and re-skins the hair mesh to them by each vertex's height below
 * the scalp and its angle around the head, so SpringBones can swing it.
 */
import * as THREE from 'three';
import { attach } from './Gear';

export interface StrandOptions {
  /** Strand angles around the head, degrees (0 = front, 90 = hero's left). */
  angles: number[];
  /** Swinging joints per strand. */
  joints: number;
  /** Strand root radius from the head axis, m. */
  radius: number;
  /** How much of the front (bangs) stays rigid, 0..1. */
  frontStiff: number;
}

const _v = new THREE.Vector3();

/** Returns one bone list per strand (root first), or null when the hair is too short to swing. */
export function rigHairStrands(hair: THREE.SkinnedMesh, head: THREE.Bone, opts: StrandOptions): THREE.Bone[][] | null {
  const geometry = hair.geometry;
  const position = geometry.getAttribute('position');
  if (!position) return null;
  hair.updateMatrixWorld(true);
  hair.skeleton.update();
  const headPos = head.getWorldPosition(new THREE.Vector3());
  // Vertices may be quantized (dequantization lives in the inverse bind
  // matrices), so read rest positions through the original skinning.
  const headIndex = hair.skeleton.bones.indexOf(head);
  const restMap = new THREE.Matrix4().copy(head.matrixWorld).multiply(hair.skeleton.boneInverses[Math.max(0, headIndex)]);
  const world: Float32Array = new Float32Array(position.count * 3);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < position.count; i++) {
    hair.getVertexPosition(i, _v).applyMatrix4(hair.matrixWorld);
    world[i * 3] = _v.x;
    world[i * 3 + 1] = _v.y;
    world[i * 3 + 2] = _v.z;
    minY = Math.min(minY, _v.y);
    maxY = Math.max(maxY, _v.y);
  }
  // The scalp line: a little below the crown; everything above stays on the head.
  const scalpY = Math.min(maxY - 0.08, headPos.y + 0.06);
  const length = scalpY - minY;
  if (length < 0.08) return null;

  const sorted = [...opts.angles].sort((a, b) => a - b);
  const strands: THREE.Bone[][] = [];
  const segment = length / opts.joints;
  for (const deg of sorted) {
    const a = THREE.MathUtils.degToRad(deg);
    const root = new THREE.Bone();
    root.name = `hair_${deg}_0`;
    attach(head, root, new THREE.Vector3(headPos.x + Math.sin(a) * opts.radius, scalpY, headPos.z + Math.cos(a) * opts.radius));
    const chain = [root];
    let parent: THREE.Bone = root;
    for (let k = 1; k <= opts.joints; k++) {
      const bone = new THREE.Bone();
      bone.name = `hair_${deg}_${k}`;
      // Hang straight down and splay slightly outward.
      bone.position.set(Math.sin(a) * 0.012, -segment, Math.cos(a) * 0.012);
      parent.add(bone);
      chain.push(bone);
      parent = bone;
    }
    strands.push(chain);
  }
  head.updateMatrixWorld(true);

  // Re-skin: two nearest strands by angle × two joints by height.
  const per = opts.joints + 1;
  const skinIndex = new Uint16Array(position.count * 4);
  const skinWeight = new Float32Array(position.count * 4);
  const angles = sorted.map((deg) => THREE.MathUtils.degToRad(deg));
  for (let i = 0; i < position.count; i++) {
    const x = world[i * 3] - headPos.x;
    const z = world[i * 3 + 2] - headPos.z;
    const av = Math.atan2(x, z);
    const front = THREE.MathUtils.clamp((Math.cos(av) - 0.3) / 0.5, 0, 1) * opts.frontStiff;
    const t = THREE.MathUtils.clamp((scalpY - world[i * 3 + 1]) / length, 0, 1) * (1 - front);
    // Bracketing strands around the circle.
    let a0 = angles.length - 1;
    for (let s = 0; s < angles.length; s++) if (angles[s] <= av) a0 = s;
    const a1 = (a0 + 1) % angles.length;
    const span = THREE.MathUtils.euclideanModulo(angles[a1] - angles[a0], Math.PI * 2) || Math.PI * 2;
    const into = THREE.MathUtils.euclideanModulo(av - angles[a0], Math.PI * 2);
    const wb = THREE.MathUtils.clamp(into / span, 0, 1);
    const u = t * opts.joints;
    const j = Math.min(opts.joints - 1, Math.floor(u));
    const f = THREE.MathUtils.clamp(u - j, 0, 1);
    const o = i * 4;
    skinIndex[o] = a0 * per + j;
    skinIndex[o + 1] = a0 * per + j + 1;
    skinIndex[o + 2] = a1 * per + j;
    skinIndex[o + 3] = a1 * per + j + 1;
    skinWeight[o] = (1 - wb) * (1 - f);
    skinWeight[o + 1] = (1 - wb) * f;
    skinWeight[o + 2] = wb * (1 - f);
    skinWeight[o + 3] = wb * f;
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  // New inverses compose the old Head mapping, so the (possibly quantized)
  // vertex space lands on the same rest pose: boneWorld · inverse = head · IBM.
  const bones = strands.flat();
  const inverses = bones.map((bone) => bone.matrixWorld.clone().invert().multiply(restMap));
  hair.bind(new THREE.Skeleton(bones, inverses), hair.bindMatrix);
  return strands;
}
