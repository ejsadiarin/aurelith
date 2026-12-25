/**
 * A coat split in front (#155). Its two skirts hang from bones round the hips
 * (`Sec_Flap_<side><i>_0`, from `elian.py`, the front one first). A raised
 * thigh would come through the cloth before it, so that side's bones slide
 * round the hip and gather behind the leg, as a split coat falls open; they
 * come back slowly, so at a run the skirts stay open. Below them the chains swing.
 *
 * All sums are done in the space the model was built in: front −z, his left −x.
 */
import * as THREE from 'three';
import { clamp, damp } from '../characters/ProceduralKit';

/** Radians a thigh is raised forward: from the first the skirt gives way, at the second it is fully aside. */
const GIVES = 0.2;
const ASIDE = 0.8;
/** Where the front edge lies then: its turn from the front, radians. */
const EDGE = THREE.MathUtils.degToRad(98);
/** Gathered cloth stands a little further off the body, m. */
const EASE = 0.018;

interface Flap {
  bone: THREE.Bone;
  rest: THREE.Matrix4;
  at: THREE.Vector3;
  /** Its turn from the front, always outward. */
  turn: number;
}

interface Side {
  flaps: Flap[];
  thigh: THREE.Object3D;
  inverse: THREE.Matrix4;
  /** 1 his right (+x), −1 his left. */
  sign: number;
  amount: number;
}

const _hips = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _x = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _down = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _q = new THREE.Quaternion();
const _y = new THREE.Vector3(0, 1, 0);

export class OpenCoat {
  private constructor(
    private readonly sides: Side[],
    private readonly hips: THREE.Object3D,
    private readonly hipsInverse: THREE.Matrix4,
  ) {}

  /** Null for whoever wears no such coat. */
  static of(scene: THREE.Object3D, left: THREE.Object3D | undefined, right: THREE.Object3D | undefined): OpenCoat | null {
    const skeletons = new Set<THREE.Skeleton>();
    scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((o as THREE.SkinnedMesh).skeleton);
    });
    const skeleton = [...skeletons].find((s) => s.bones.some((b) => /Sec_Flap_/.test(b.name)));
    if (!skeleton || !left || !right) return null;
    const { bones, boneInverses } = skeleton;
    const inverse = (bone: THREE.Object3D): THREE.Matrix4 | undefined => boneInverses[bones.indexOf(bone as THREE.Bone)];
    const hips = bones.find((b) => /Sec_Flap_/.test(b.name))?.parent;
    const base = hips && inverse(hips);
    if (!base) return null;
    const middle = -base.elements[14];
    const sides: Side[] = [];
    for (const [letter, thigh, sign] of [['L', left, -1], ['R', right, 1]] as const) {
      const rest = inverse(thigh);
      if (!rest) return null;
      const flaps = bones
        .filter((b) => new RegExp(`Sec_Flap_${letter}\\d`).test(b.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((bone): Flap => {
          const m = (inverse(bone) as THREE.Matrix4).clone().invert();
          const at = new THREE.Vector3().setFromMatrixPosition(m);
          return { bone, rest: m, at, turn: Math.atan2(sign * at.x, middle - at.z) };
        });
      if (flaps.length < 2) return null;
      sides.push({ flaps, thigh, inverse: rest, sign, amount: 0 });
    }
    return new OpenCoat(sides, hips, base);
  }

  /** After the pose is set and the world matrices are fresh, before the springs. */
  update(dt: number): void {
    _hips.multiplyMatrices(this.hips.matrixWorld, this.hipsInverse).invert();
    for (const side of this.sides) {
      const { flaps, sign } = side;
      _m.multiplyMatrices(side.thigh.matrixWorld, side.inverse).premultiply(_hips).decompose(_p, _q, _s);
      _down.set(0, -1, 0).applyQuaternion(_q);
      const k = clamp((Math.atan2(-_down.z, -_down.y) - GIVES) / (ASIDE - GIVES), 0, 1);
      const want = k * k * (3 - 2 * k);
      side.amount = damp(side.amount, want, want > side.amount ? 26 : 2.6, dt);
      const [first, last] = [flaps[0].turn, flaps[flaps.length - 1].turn];
      const edge = first + (Math.max(EDGE, first) - first) * side.amount;
      for (const flap of flaps) {
        const turn = edge + ((flap.turn - first) / (last - first)) * (last - edge);
        // Its new place on the ring the bones make at rest.
        let i = 1;
        while (i < flaps.length - 1 && flaps[i].turn < turn) i += 1;
        const [a, b] = [flaps[i - 1], flaps[i]];
        _p.lerpVectors(a.at, b.at, clamp((turn - a.turn) / (b.turn - a.turn), 0, 1));
        _p.x += sign * Math.sin(turn) * EASE * side.amount;
        _p.z -= Math.cos(turn) * EASE * side.amount;
        _q.setFromAxisAngle(_y, -sign * (turn - flap.turn));
        // The model's movement at this bone, put into the hips' own space.
        _x.makeTranslation(-flap.at.x, -flap.at.y, -flap.at.z);
        _m.compose(_p, _q, _one).multiply(_x).multiply(flap.rest).premultiply(this.hipsInverse);
        _m.decompose(flap.bone.position, flap.bone.quaternion, flap.bone.scale);
        flap.bone.updateMatrix();
        flap.bone.updateMatrixWorld(true);
      }
    }
  }
}
