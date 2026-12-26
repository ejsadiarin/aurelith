/**
 * A coat split in front (#155). Its two skirts hang from bones round the hips
 * (`Sec_Flap_<side><i>_0`, from `elian.py`, the front one first). A raised
 * thigh would come through the cloth before it, so that side's bones slide
 * round the hip and gather behind the leg, as a split coat falls open; they
 * come back slowly, so at a run the skirts stay open. Below them the chains swing.
 * Short skirts (`Sec_Flap_<side>s<i>_0`, from `outfits.py`) are also carried along by a thigh that swings back.
 *
 * All sums are done in the space the model was built in: front −z, his left −x.
 */
import * as THREE from 'three';
import { clamp, damp } from '../characters/ProceduralKit';

/** Radians a thigh is raised forward: from the first the skirt gives way, at the second it is fully aside. */
const GIVES = 0.05;
const ASIDE = 0.75;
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
  /** How much of a thigh's swing to the back it takes. */
  back: number;
}

interface Side {
  flaps: Flap[];
  thigh: THREE.Object3D;
  inverse: THREE.Matrix4;
  /** The thigh's joint, in the built model. */
  joint: THREE.Vector3;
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
const _ax = new THREE.Vector3(1, 0, 0);
const _r = new THREE.Quaternion();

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
        .filter((b) => new RegExp(`Sec_Flap_${letter}s?\\d`).test(b.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((bone): Flap => {
          const m = (inverse(bone) as THREE.Matrix4).clone().invert();
          const at = new THREE.Vector3().setFromMatrixPosition(m);
          const turn = Math.atan2(sign * at.x, middle - at.z);
          return { bone, rest: m, at, turn, back: /Sec_Flap_[LR]s/.test(bone.name) ? 1 - 0.65 * THREE.MathUtils.smoothstep(turn, 2.2, 3.1) : 0 };
        });
      if (flaps.length < 2) return null;
      sides.push({ flaps, thigh, inverse: rest, joint: new THREE.Vector3().setFromMatrixPosition(rest.clone().invert()), sign, amount: 0 });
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
      const swing = Math.max(Math.atan2(_down.z, -_down.y), 0);
      const k = clamp((Math.atan2(-_down.z, -_down.y) - GIVES) / (ASIDE - GIVES), 0, 1);
      const want = k * (2 - k);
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
        if (flap.back * swing > 0) {
          _r.setFromAxisAngle(_ax, -swing * flap.back);
          _p.sub(side.joint).applyQuaternion(_r).add(side.joint);
          _q.premultiply(_r);
        }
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
